const assert = require("node:assert/strict");
const test = require("node:test");

process.env.SMTP_HOST = "smtp.example.test";
process.env.SMTP_PORT = "465";
delete process.env.SMTP_SECURE;
process.env.SMTP_USER = "sender@example.test";
process.env.SMTP_PASS = "smtp-secret";
process.env.MAIL_FROM = "Moataz Hafez <sender@example.test>";
process.env.OWNER_EMAIL = "owner@example.test";

const nodemailer = require("nodemailer");
const {
  sendContactEmails,
  sendCustomerCompletedEmail,
  sendCustomerPendingEmail,
  sendOwnerPurchaseEmail,
} = require("../services/emailService");

const originalCreateTransport = nodemailer.createTransport;
let sentMail = [];

const order = {
  id: 12,
  order_number: "MH-TEST-123",
  customer_name: "Alex Client",
  customer_email: "alex@example.test",
  customer_phone: "+201000000000",
  payment_method: "paymob",
  payment_status: "pending",
  order_status: "pending",
  subtotal: 120,
  discount: 21,
  total: 99,
  paymob_order_id: null,
  paymob_transaction_id: null,
  created_at: "2026-06-09T10:00:00.000Z",
};

const items = [
  {
    product_name: "Macro Guide",
    quantity: 1,
    total: 99,
  },
];

test.beforeEach(() => {
  sentMail = [];
  nodemailer.createTransport = () => ({
    sendMail: async (mail) => {
      sentMail.push(mail);
      return { messageId: `test-${sentMail.length}` };
    },
  });
});

test.afterEach(() => {
  nodemailer.createTransport = originalCreateTransport;
});

test("sends owner and customer contact emails with escaped message content", async () => {
  await sendContactEmails({
    name: "Alex <Client>",
    email: "alex@example.test",
    subject: "Coaching <help>",
    message: "Hello <b>team</b>",
  });

  assert.equal(sentMail.length, 2);

  const ownerMail = sentMail.find((mail) => mail.to === "owner@example.test");
  const customerMail = sentMail.find((mail) => mail.to === "alex@example.test");

  assert.ok(ownerMail);
  assert.ok(customerMail);
  assert.equal(ownerMail.replyTo, "alex@example.test");
  assert.match(ownerMail.subject, /New contact message/);
  assert.match(ownerMail.html, /Hello &lt;b&gt;team&lt;\/b&gt;/);
  assert.doesNotMatch(ownerMail.html, /Hello <b>team<\/b>/);
  assert.match(customerMail.subject, /received your message/i);
});

test("renders a light branded pending customer email without download links", async () => {
  await sendCustomerPendingEmail(order, items);

  assert.equal(sentMail.length, 1);
  const mail = sentMail[0];

  assert.equal(mail.to, "alex@example.test");
  assert.match(mail.subject, /payment pending/i);
  assert.match(mail.html, /Payment Pending/);
  assert.match(mail.html, /No download link is included yet/);
  assert.doesNotMatch(mail.html, /<img/i);
  assert.doesNotMatch(mail.html, /logo\.png/i);
  assert.doesNotMatch(mail.html, /download\/token/);
  assert.doesNotMatch(mail.html, /background:#0a0a0a/i);
});

test("sends completed customer email with receipt and secure download link", async () => {
  await sendCustomerCompletedEmail(
    { ...order, payment_status: "paid", order_status: "paid" },
    [
      {
        productName: "Macro Guide",
        url: "https://client.example.test/download/token?x=1&y=2",
      },
    ],
    items,
  );

  assert.equal(sentMail.length, 1);
  const mail = sentMail[0];

  assert.equal(mail.to, "alex@example.test");
  assert.match(mail.subject, /Payment confirmed/);
  assert.match(mail.html, /Your Download Is Ready/);
  assert.match(mail.html, /<a href="https:\/\/client\.example\.test\/download\/token\?x=1&amp;y=2"[^>]*>Download product<\/a>/);
  assert.match(mail.text, /https:\/\/client\.example\.test\/download\/token\?x=1&y=2/);
  assert.doesNotMatch(mail.html, />https:\/\/client\.example\.test\/download\/token/);
  assert.doesNotMatch(mail.html, /<img/i);
  assert.doesNotMatch(mail.html, /background:#0a0a0a/i);
});

test("sends owner purchase email with pending action required", async () => {
  await sendOwnerPurchaseEmail(order, items);

  assert.equal(sentMail.length, 1);
  const mail = sentMail[0];

  assert.equal(mail.to, "owner@example.test");
  assert.equal(mail.replyTo, "alex@example.test");
  assert.match(mail.subject, /New purchase MH-TEST-123/);
  assert.match(mail.html, /Admin action required/);
  assert.match(mail.text, /Payment status: pending/);
  assert.match(mail.text, /Transaction\/order ID/);
});
