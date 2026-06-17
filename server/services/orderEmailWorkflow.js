const db = require("../db/pool");
const Order = require("../models/Order");
const emailService = require("./emailService");
const { createDownloadTokens } = require("../controllers/downloadController");

const EMAIL_EVENTS = {
  customerPending: {
    label: "customer pending purchase email",
    flag: "customer_pending_email_sent",
    sentAt: "customer_pending_email_sent_at",
    condition: "payment_status='pending' AND order_status='pending'",
  },
  customerCompleted: {
    label: "customer completed purchase email",
    flag: "customer_completed_email_sent",
    sentAt: "customer_completed_email_sent_at",
    condition: "(payment_status='paid' OR order_status IN ('paid','completed'))",
  },
  ownerPurchase: {
    label: "owner purchase notification email",
    flag: "owner_notification_email_sent",
    sentAt: "owner_notification_email_sent_at",
    condition: "TRUE",
  },
};

function isCompletedOrder(order) {
  if (!order) return false;
  return order.payment_status === "paid" || ["paid", "completed"].includes(order.order_status);
}

function compactError(error) {
  return String(error?.message || error || "Unknown email error").slice(0, 500);
}

function createOrderEmailWorkflow(deps = {}) {
  const database = deps.db || db;
  const orderModel = deps.Order || Order;
  const mailer = deps.emailService || emailService;
  const tokenFactory = deps.createDownloadTokens || createDownloadTokens;
  const logger = deps.logger || console;

  function mapOrder(row) {
    return orderModel.mapOrder ? orderModel.mapOrder(row) : row;
  }

  async function claimEmail(orderId, eventName) {
    const event = EMAIL_EVENTS[eventName];
    if (!event) throw new Error(`Unknown order email event: ${eventName}`);

    const { rows } = await database.query(
      `UPDATE orders
       SET ${event.flag}=true,
           ${event.sentAt}=NOW(),
           email_last_error=NULL
       WHERE id=$1
         AND ${event.flag}=false
         AND ${event.condition}
       RETURNING *`,
      [orderId],
    );
    return mapOrder(rows[0]);
  }

  async function resetEmail(orderId, eventName, error) {
    const event = EMAIL_EVENTS[eventName];
    await database.query(
      `UPDATE orders
       SET ${event.flag}=false,
           ${event.sentAt}=NULL,
           email_last_error=$2
       WHERE id=$1`,
      [orderId, compactError(error)],
    );
  }

  async function markEmailSuccessful(orderId, eventName) {
    if (eventName !== "customerCompleted") return;
    await database.query("UPDATE orders SET download_email_sent=true WHERE id=$1", [orderId]);
  }

  async function deliverClaimedEmail(orderId, eventName, send) {
    const event = EMAIL_EVENTS[eventName];
    const claimedOrder = await claimEmail(orderId, eventName);
    if (!claimedOrder) {
      logger.log(`Order email skipped. Order: ${orderId}. Event: ${event.label}. Reason: already sent or status does not match.`);
      return { skipped: true, reason: "already_sent_or_status_mismatch", event: eventName };
    }

    try {
      const result = await send(claimedOrder);
      if (result?.skipped) {
        throw new Error(`SMTP skipped email: ${result.reason || "unknown reason"}`);
      }
      await markEmailSuccessful(orderId, eventName);
      return { sent: true, event: eventName };
    } catch (error) {
      await resetEmail(orderId, eventName, error);
      logger.error(`Order email failed. Order: ${orderId}. Event: ${event.label}. Error: ${compactError(error)}`);
      return { failed: true, event: eventName, error };
    }
  }

  async function sendOwnerPurchaseEmailIfNeeded(orderId) {
    return deliverClaimedEmail(orderId, "ownerPurchase", async (order) => {
      const items = await orderModel.items(order.id);
      return mailer.sendOwnerPurchaseEmail(order, items);
    });
  }

  async function sendCustomerPendingEmailIfNeeded(orderId) {
    return deliverClaimedEmail(orderId, "customerPending", async (order) => {
      const items = await orderModel.items(order.id);
      return mailer.sendCustomerPendingEmail(order, items);
    });
  }

  async function sendCustomerCompletedEmailIfNeeded(orderId) {
    return deliverClaimedEmail(orderId, "customerCompleted", async (order) => {
      if (!isCompletedOrder(order)) {
        throw new Error("Completed purchase email requested for an unpaid order.");
      }

      const links = await tokenFactory(order);
      if (!links.length) {
        throw new Error("Completed purchase email could not be sent because no download links were generated.");
      }

      const items = await orderModel.items(order.id);
      return mailer.sendCustomerCompletedEmail(order, links, items);
    });
  }

  async function sendOrderCreatedEmails(orderId) {
    const owner = await sendOwnerPurchaseEmailIfNeeded(orderId);
    const order = await orderModel.findById(orderId);
    const pending = order?.payment_status === "pending" && order?.order_status === "pending"
      ? await sendCustomerPendingEmailIfNeeded(orderId)
      : { skipped: true, reason: "not_pending", event: "customerPending" };
    const completed = isCompletedOrder(order)
      ? await sendCustomerCompletedEmailIfNeeded(orderId)
      : { skipped: true, reason: "not_completed", event: "customerCompleted" };
    return { owner, pending, completed };
  }

  return {
    sendOrderCreatedEmails,
    sendOwnerPurchaseEmailIfNeeded,
    sendCustomerPendingEmailIfNeeded,
    sendCustomerCompletedEmailIfNeeded,
    isCompletedOrder,
  };
}

const workflow = createOrderEmailWorkflow();

module.exports = {
  ...workflow,
  createOrderEmailWorkflow,
  isCompletedOrder,
};
