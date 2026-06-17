const assert = require("node:assert/strict");
const test = require("node:test");
const { createOrderEmailWorkflow } = require("../services/orderEmailWorkflow");

const baseOrder = {
  id: 1,
  order_number: "MH-WORKFLOW-1",
  customer_name: "Alex Client",
  customer_email: "alex@example.test",
  customer_phone: "+201000000000",
  payment_method: "cash",
  payment_status: "pending",
  order_status: "pending",
  subtotal: 120,
  discount: 20,
  total: 100,
  paymob_order_id: null,
  paymob_transaction_id: null,
  download_email_sent: false,
  customer_pending_email_sent: false,
  customer_pending_email_sent_at: null,
  customer_completed_email_sent: false,
  customer_completed_email_sent_at: null,
  owner_notification_email_sent: false,
  owner_notification_email_sent_at: null,
  email_last_error: null,
  created_at: "2026-06-09T10:00:00.000Z",
};

const items = [
  {
    product_name: "Macro Guide",
    quantity: 1,
    total: 100,
  },
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function detectEvent(sql) {
  if (sql.includes("customer_pending_email_sent")) return {
    flag: "customer_pending_email_sent",
    sentAt: "customer_pending_email_sent_at",
    type: "customerPending",
  };
  if (sql.includes("customer_completed_email_sent")) return {
    flag: "customer_completed_email_sent",
    sentAt: "customer_completed_email_sent_at",
    type: "customerCompleted",
  };
  if (sql.includes("owner_notification_email_sent")) return {
    flag: "owner_notification_email_sent",
    sentAt: "owner_notification_email_sent_at",
    type: "ownerPurchase",
  };
  return null;
}

function statusMatches(order, type) {
  if (type === "customerPending") {
    return order.payment_status === "pending" && order.order_status === "pending";
  }
  if (type === "customerCompleted") {
    return order.payment_status === "paid" || ["paid", "completed"].includes(order.order_status);
  }
  return true;
}

function createHarness(initialOrder = baseOrder, options = {}) {
  const state = { order: clone(initialOrder), sent: [], tokenCalls: 0, logs: [], errors: [] };
  const db = {
    async query(sql, params) {
      if (sql.includes("RETURNING *")) {
        const event = detectEvent(sql);
        assert.ok(event, `Unhandled claim SQL: ${sql}`);

        if (!state.order || state.order.id !== params[0] || state.order[event.flag] || !statusMatches(state.order, event.type)) {
          return { rows: [] };
        }

        state.order[event.flag] = true;
        state.order[event.sentAt] = "now";
        state.order.email_last_error = null;
        return { rows: [clone(state.order)] };
      }

      if (sql.includes("download_email_sent=true")) {
        assert.equal(params[0], state.order.id);
        state.order.download_email_sent = true;
        return { rows: [] };
      }

      if (sql.includes("email_last_error=$2")) {
        const event = detectEvent(sql);
        assert.ok(event, `Unhandled reset SQL: ${sql}`);
        assert.equal(params[0], state.order.id);
        state.order[event.flag] = false;
        state.order[event.sentAt] = null;
        state.order.email_last_error = params[1];
        return { rows: [] };
      }

      throw new Error(`Unhandled SQL in test harness: ${sql}`);
    },
  };

  const Order = {
    mapOrder: (row) => row,
    findById: async () => clone(state.order),
    items: async () => clone(items),
  };

  const emailService = {
    sendOwnerPurchaseEmail: async () => {
      state.sent.push("owner");
      return { messageId: "owner" };
    },
    sendCustomerPendingEmail: async () => {
      state.sent.push("pending");
      return { messageId: "pending" };
    },
    sendCustomerCompletedEmail: async () => {
      state.sent.push("completed");
      if (options.completedSkipped) return { skipped: true, reason: "smtp_not_configured" };
      return { messageId: "completed" };
    },
  };

  const workflow = createOrderEmailWorkflow({
    db,
    Order,
    emailService,
    createDownloadTokens: async () => {
      state.tokenCalls += 1;
      return options.noLinks ? [] : [{ productName: "Macro Guide", url: "https://client.example.test/download/token" }];
    },
    logger: {
      log: (message) => state.logs.push(message),
      error: (message) => state.errors.push(message),
    },
  });

  return { workflow, state };
}

test("new pending purchase sends owner and customer pending emails without completed email", async () => {
  const { workflow, state } = createHarness();

  const result = await workflow.sendOrderCreatedEmails(state.order.id);

  assert.deepEqual(state.sent, ["owner", "pending"]);
  assert.equal(result.completed.skipped, true);
  assert.equal(state.order.owner_notification_email_sent, true);
  assert.equal(state.order.customer_pending_email_sent, true);
  assert.equal(state.order.customer_completed_email_sent, false);
  assert.equal(state.order.download_email_sent, false);
  assert.equal(state.tokenCalls, 0);
});

test("purchase-created emails are not duplicated for the same order", async () => {
  const { workflow, state } = createHarness();

  await workflow.sendOrderCreatedEmails(state.order.id);
  await workflow.sendOrderCreatedEmails(state.order.id);

  assert.deepEqual(state.sent, ["owner", "pending"]);
  assert.equal(state.logs.some((message) => message.includes("already sent")), true);
});

test("completed purchase sends customer download email once and marks completed flags", async () => {
  const { workflow, state } = createHarness({
    ...baseOrder,
    payment_status: "paid",
    order_status: "paid",
    owner_notification_email_sent: true,
  });

  await workflow.sendCustomerCompletedEmailIfNeeded(state.order.id);
  await workflow.sendCustomerCompletedEmailIfNeeded(state.order.id);

  assert.deepEqual(state.sent, ["completed"]);
  assert.equal(state.tokenCalls, 1);
  assert.equal(state.order.customer_completed_email_sent, true);
  assert.equal(state.order.download_email_sent, true);
});

test("manual approval from pending to completed sends the customer completed email", async () => {
  const { workflow, state } = createHarness({
    ...baseOrder,
    customer_pending_email_sent: true,
    owner_notification_email_sent: true,
  });

  state.order.payment_status = "paid";
  state.order.order_status = "completed";

  await workflow.sendCustomerCompletedEmailIfNeeded(state.order.id);

  assert.deepEqual(state.sent, ["completed"]);
  assert.equal(state.order.customer_completed_email_sent, true);
  assert.equal(state.order.download_email_sent, true);
});

test("unpaid failed order never generates download links", async () => {
  const { workflow, state } = createHarness({
    ...baseOrder,
    payment_status: "failed",
    order_status: "cancelled",
  });

  const result = await workflow.sendCustomerCompletedEmailIfNeeded(state.order.id);

  assert.equal(result.skipped, true);
  assert.equal(state.tokenCalls, 0);
  assert.deepEqual(state.sent, []);
  assert.equal(state.order.customer_completed_email_sent, false);
});

test("skipped SMTP resets completed email flag so it can be retried", async () => {
  const { workflow, state } = createHarness({
    ...baseOrder,
    payment_status: "paid",
    order_status: "paid",
  }, { completedSkipped: true });

  const result = await workflow.sendCustomerCompletedEmailIfNeeded(state.order.id);

  assert.equal(result.failed, true);
  assert.equal(state.order.customer_completed_email_sent, false);
  assert.equal(state.order.download_email_sent, false);
  assert.match(state.order.email_last_error, /SMTP skipped email/);
});
