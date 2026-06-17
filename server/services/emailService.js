const nodemailer = require("nodemailer");
const env = require("../config/env");
const Order = require("../models/Order");

const brand = {
  name: "Moataz Hafez Nutrition",
  tagline: "Digital fitness and nutrition",
  pageBg: "#f5f6ee",
  cardBg: "#ffffff",
  softBg: "#f9fbf1",
  ink: "#161e00",
  text: "#22251f",
  muted: "#626a58",
  dim: "#8e9379",
  accent: "#c3f400",
  accentDim: "#abd600",
  border: "#e2e7d4",
  danger: "#b42318",
};

function isConfigured() {
  return Boolean(env.mail.host && env.mail.user && env.mail.pass);
}

function createTransporter() {
  if (!isConfigured()) return null;
  return nodemailer.createTransport({
    host: env.mail.host,
    port: env.mail.port,
    secure: env.mail.secure,
    auth: {
      user: env.mail.user,
      pass: env.mail.pass,
    },
  });
}

function safeHeader(value) {
  return String(value || "").replace(/[\r\n]+/g, " ").trim();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function formatMoney(value, currency = "EGP") {
  const amount = Number(value || 0);
  try {
    return new Intl.NumberFormat("en-EG", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch (error) {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function compactError(error) {
  return String(error?.message || error || "Unknown email error").slice(0, 500);
}

function productNames(items = []) {
  return items.map((item) => item.product_name).filter(Boolean).join(", ") || "Digital product";
}

function renderEmailLayout({ preheader, eyebrow, title, intro, children }) {
  const safePreheader = escapeHtml(preheader || title || brand.name);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escapeHtml(title)}</title>
    <style>
      @media screen and (max-width: 620px) {
        .email-shell { width: 100% !important; }
        .email-pad { padding-left: 18px !important; padding-right: 18px !important; }
        .email-title { font-size: 28px !important; line-height: 1.12 !important; }
        .stack-column { display: block !important; width: 100% !important; text-align: left !important; padding-left: 0 !important; padding-right: 0 !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${brand.pageBg};color:${brand.text};font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${safePreheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${brand.pageBg};">
      <tr>
        <td align="center" style="padding:28px 12px;">
          <table role="presentation" width="640" cellspacing="0" cellpadding="0" border="0" class="email-shell" style="width:640px;max-width:640px;background:${brand.cardBg};border:1px solid ${brand.border};border-radius:18px;overflow:hidden;">
            <tr>
              <td class="email-pad" style="padding:26px 34px 20px;background:${brand.cardBg};border-bottom:4px solid ${brand.accent};">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td valign="middle">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:21px;line-height:1.15;font-weight:900;letter-spacing:.02em;text-transform:uppercase;color:${brand.ink};">${escapeHtml(brand.name)}</div>
                      <div style="margin-top:5px;font-size:12px;line-height:1.4;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:${brand.dim};">${escapeHtml(brand.tagline)}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:34px 34px 10px;">
                ${eyebrow ? `<div style="display:inline-block;margin-bottom:12px;padding:7px 11px;border-radius:999px;background:${brand.accent};color:${brand.ink};font-size:11px;line-height:1;font-weight:900;text-transform:uppercase;letter-spacing:.1em;">${escapeHtml(eyebrow)}</div>` : ""}
                <h1 class="email-title" style="margin:0;color:${brand.ink};font-family:Arial,Helvetica,sans-serif;font-size:36px;line-height:1.08;font-weight:900;letter-spacing:-.03em;">${escapeHtml(title)}</h1>
                ${intro ? `<p style="margin:16px 0 0;color:${brand.muted};font-size:16px;line-height:1.7;">${escapeHtml(intro)}</p>` : ""}
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:10px 34px 34px;">
                ${children}
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:22px 34px;background:${brand.softBg};border-top:1px solid ${brand.border};">
                <p style="margin:0;color:${brand.muted};font-size:13px;line-height:1.7;">Need help? Reply to this email and the team will take care of you.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function renderParagraph(text) {
  return `<p style="margin:0 0 18px;color:${brand.muted};font-size:15px;line-height:1.75;">${escapeHtml(text)}</p>`;
}

function renderSectionTitle(title) {
  return `<h2 style="margin:28px 0 12px;color:${brand.ink};font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:1.25;font-weight:900;text-transform:uppercase;letter-spacing:.02em;">${escapeHtml(title)}</h2>`;
}

function renderInfoBox(children, options = {}) {
  const borderColor = options.borderColor || brand.border;
  const background = options.background || brand.softBg;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0;border:1px solid ${borderColor};border-radius:14px;background:${background};">
    <tr><td style="padding:18px;">${children}</td></tr>
  </table>`;
}

function renderButton(url, label) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0;">
    <tr>
      <td bgcolor="${brand.accent}" style="border-radius:999px;background:${brand.accent};">
        <a href="${escapeAttribute(url)}" target="_blank" style="display:inline-block;padding:13px 22px;color:${brand.ink};font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.35;font-weight:900;text-decoration:none;letter-spacing:.01em;white-space:nowrap;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>`;
}

function renderKeyValueRows(rows) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    ${rows.map(([label, value]) => `
      <tr>
        <td valign="top" style="padding:8px 0;color:${brand.dim};font-size:12px;line-height:1.4;font-weight:900;text-transform:uppercase;letter-spacing:.08em;">${escapeHtml(label)}</td>
        <td valign="top" align="right" style="padding:8px 0 8px 16px;color:${brand.text};font-size:14px;line-height:1.5;font-weight:700;">${escapeHtml(value || "-")}</td>
      </tr>`).join("")}
  </table>`;
}

function renderReceiptTable(order, items = [], totalLabel = "Total") {
  const rows = items.map((item) => `
    <tr>
      <td style="padding:13px 0;border-bottom:1px solid ${brand.border};color:${brand.text};font-size:14px;line-height:1.5;font-weight:700;">${escapeHtml(item.product_name)}</td>
      <td align="center" style="padding:13px 10px;border-bottom:1px solid ${brand.border};color:${brand.muted};font-size:14px;line-height:1.5;">${escapeHtml(item.quantity || 1)}</td>
      <td align="right" style="padding:13px 0;border-bottom:1px solid ${brand.border};color:${brand.ink};font-size:14px;line-height:1.5;font-weight:900;">${escapeHtml(formatMoney(item.total))}</td>
    </tr>`).join("");

  const discountRow = Number(order.discount || 0) > 0
    ? `<tr>
        <td colspan="2" align="right" style="padding:7px 0;color:${brand.muted};font-size:14px;line-height:1.5;">Discount</td>
        <td align="right" style="padding:7px 0;color:${brand.muted};font-size:14px;line-height:1.5;">-${escapeHtml(formatMoney(order.discount))}</td>
      </tr>`
    : "";

  return renderInfoBox(`
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td style="padding:0 0 10px;color:${brand.dim};font-size:11px;line-height:1.4;font-weight:900;text-transform:uppercase;letter-spacing:.1em;">Product</td>
        <td align="center" style="padding:0 10px 10px;color:${brand.dim};font-size:11px;line-height:1.4;font-weight:900;text-transform:uppercase;letter-spacing:.1em;">Qty</td>
        <td align="right" style="padding:0 0 10px;color:${brand.dim};font-size:11px;line-height:1.4;font-weight:900;text-transform:uppercase;letter-spacing:.1em;">Line Total</td>
      </tr>
      ${rows}
      <tr>
        <td colspan="2" align="right" style="padding:18px 0 7px;color:${brand.muted};font-size:14px;line-height:1.5;">Subtotal</td>
        <td align="right" style="padding:18px 0 7px;color:${brand.muted};font-size:14px;line-height:1.5;">${escapeHtml(formatMoney(order.subtotal))}</td>
      </tr>
      ${discountRow}
      <tr>
        <td colspan="2" align="right" style="padding:10px 0 0;color:${brand.ink};font-size:16px;line-height:1.4;font-weight:900;">${escapeHtml(totalLabel)}</td>
        <td align="right" style="padding:10px 0 0;color:${brand.ink};font-size:20px;line-height:1.4;font-weight:900;">${escapeHtml(formatMoney(order.total))}</td>
      </tr>
    </table>`);
}

function renderDownloadLinks(links = []) {
  if (!links.length) return "";
  return `${renderSectionTitle("Secure Download")}${links.map((item) => renderInfoBox(`
    <div style="color:${brand.ink};font-size:16px;line-height:1.4;font-weight:900;margin-bottom:8px;">${escapeHtml(item.productName)}</div>
    ${renderButton(item.url, "Download product")}
    <div style="color:${brand.muted};font-size:12px;line-height:1.6;">This secure link is only active after payment confirmation. Keep it private.</div>
  `, { background: "#ffffff" })).join("")}${renderParagraph("Your download links may expire after 30 days. You can also find available downloads in your account library.")}`;
}

function buildPlainOrderSummary(order, items = [], links = []) {
  const itemLines = items.map((item) => `- ${item.product_name} x${item.quantity || 1}: ${formatMoney(item.total)}`).join("\n");
  const linkLines = links.map((item) => `- ${item.productName}: ${item.url}`).join("\n");
  return [
    `Order: ${order.order_number}`,
    `Customer: ${order.customer_name}`,
    `Products: ${productNames(items)}`,
    `Payment status: ${order.payment_status}`,
    `Order total: ${formatMoney(order.total)}`,
    order.created_at ? `Purchase date: ${formatDate(order.created_at)}` : null,
    "",
    "Receipt:",
    itemLines || "- Digital product",
    `Subtotal: ${formatMoney(order.subtotal)}`,
    Number(order.discount || 0) > 0 ? `Discount: -${formatMoney(order.discount)}` : null,
    `Total: ${formatMoney(order.total)}`,
    linkLines ? ["", "Download links:", linkLines].join("\n") : null,
  ].filter(Boolean).join("\n");
}

async function sendMail({ to, subject, html, text, replyTo }) {
  const recipients = Array.isArray(to) ? to.filter(Boolean).join(", ") : to;
  const safeSubject = safeHeader(subject);
  if (!recipients) {
    console.log(`Email skipped because no recipient was provided. Subject: ${safeSubject}`);
    return { skipped: true, reason: "missing_recipient" };
  }

  const transporter = createTransporter();
  if (!transporter) {
    console.log(`Email skipped because SMTP is not configured. To: ${recipients}. Subject: ${safeSubject}`);
    return { skipped: true, reason: "smtp_not_configured" };
  }

  try {
    const result = await transporter.sendMail({
      from: env.mail.from,
      to: recipients,
      subject: safeSubject,
      html,
      text,
      replyTo: replyTo ? safeHeader(replyTo) : undefined,
    });
    console.log(`Email sent. To: ${recipients}. Subject: ${safeSubject}. MessageId: ${result.messageId || "n/a"}`);
    return result;
  } catch (error) {
    console.error(`Email failed. To: ${recipients}. Subject: ${safeSubject}. Error: ${compactError(error)}`);
    throw error;
  }
}

async function sendCustomerPendingEmail(order, items = []) {
  const html = renderEmailLayout({
    preheader: `Order ${order.order_number} was received and payment is pending.`,
    eyebrow: "Order received",
    title: "Payment Pending",
    intro: `Hi ${order.customer_name}, thanks for your order. We received it successfully and are waiting for payment confirmation.`,
    children: [
      renderInfoBox(renderKeyValueRows([
        ["Order ID", order.order_number],
        ["Products", productNames(items)],
        ["Payment status", "Pending"],
        ["Order total", formatMoney(order.total)],
        ["Purchase date", formatDate(order.created_at)],
      ])),
      renderParagraph("No download link is included yet. As soon as payment is completed or your manual payment is approved, we will send a second email with your secure download link and final receipt."),
      renderSectionTitle("Order Receipt"),
      renderReceiptTable(order, items, "Amount Due"),
    ].join(""),
  });

  return sendMail({
    to: order.customer_email,
    subject: `Order received, payment pending - ${order.order_number}`,
    html,
    text: [
      `Hi ${order.customer_name},`,
      "",
      `We received order ${order.order_number}. Payment is still pending, so no download link is included yet.`,
      "",
      buildPlainOrderSummary(order, items),
    ].join("\n"),
  });
}

async function sendCustomerCompletedEmail(order, links = [], items = []) {
  const html = renderEmailLayout({
    preheader: `Receipt and secure download links for order ${order.order_number}.`,
    eyebrow: "Payment completed",
    title: "Your Download Is Ready",
    intro: `Hi ${order.customer_name}, thank you for your purchase. Your payment is confirmed and your secure download link is ready below.`,
    children: [
      renderInfoBox(renderKeyValueRows([
        ["Order ID", order.order_number],
        ["Products", productNames(items)],
        ["Payment status", "Completed"],
        ["Order total", formatMoney(order.total)],
        ["Purchase date", formatDate(order.created_at)],
      ])),
      renderDownloadLinks(links),
      renderSectionTitle("Order Receipt"),
      renderReceiptTable(order, items, "Paid"),
      renderParagraph("Thank you for trusting the Moataz Hafez Nutrition system. Use the guide, keep your meals consistent, and build from the numbers."),
    ].join(""),
  });

  return sendMail({
    to: order.customer_email,
    subject: `Payment confirmed and download ready - ${order.order_number}`,
    html,
    text: [
      `Hi ${order.customer_name},`,
      "",
      `Your payment for order ${order.order_number} is confirmed. Thank you for your purchase.`,
      "",
      buildPlainOrderSummary(order, items, links),
    ].join("\n"),
  });
}

async function sendOwnerPurchaseEmail(order, items = []) {
  const isPending = order.payment_status === "pending" || order.order_status === "pending";
  const adminNote = isPending
    ? "Admin action required: payment is pending. Review the order and approve it only after payment is confirmed."
    : "No manual action is required unless you need to review the order.";

  const html = renderEmailLayout({
    preheader: `New purchase ${order.order_number} from ${order.customer_name}.`,
    eyebrow: "New purchase",
    title: isPending ? "Purchase Needs Review" : "Purchase Completed",
    intro: `A new purchase was created on the website. Current payment status: ${order.payment_status}.`,
    children: [
      renderInfoBox(renderKeyValueRows([
        ["Customer", order.customer_name],
        ["Customer email", order.customer_email],
        ["Products", productNames(items)],
        ["Payment status", order.payment_status],
        ["Order total", formatMoney(order.total)],
        ["Purchase date", formatDate(order.created_at)],
        ["Order ID", order.order_number],
        ["Transaction ID", order.paymob_transaction_id || order.paymob_order_id || "Not available yet"],
      ])),
      renderInfoBox(`<div style="color:${isPending ? brand.danger : brand.ink};font-size:15px;line-height:1.7;font-weight:800;">${escapeHtml(adminNote)}</div>`, {
        background: isPending ? "#fff7ed" : brand.softBg,
        borderColor: isPending ? "#fed7aa" : brand.border,
      }),
      renderSectionTitle("Purchase Details"),
      renderReceiptTable(order, items, "Total"),
    ].join(""),
  });

  return sendMail({
    to: env.mail.ownerEmail,
    subject: `New purchase ${order.order_number} - ${order.payment_status} - ${formatMoney(order.total)}`,
    html,
    text: [
      `New purchase ${order.order_number}`,
      `Customer: ${order.customer_name}`,
      `Email: ${order.customer_email}`,
      `Products: ${productNames(items)}`,
      `Payment status: ${order.payment_status}`,
      `Order total: ${formatMoney(order.total)}`,
      `Purchase date: ${formatDate(order.created_at)}`,
      `Transaction/order ID: ${order.paymob_transaction_id || order.paymob_order_id || order.order_number}`,
      "",
      adminNote,
      "",
      buildPlainOrderSummary(order, items),
    ].join("\n"),
    replyTo: order.customer_email,
  });
}

async function sendDownloadEmail(order, links) {
  const items = await Order.items(order.id);
  return sendCustomerCompletedEmail(order, links, items);
}

async function sendContactEmails({ name, email, subject, message }) {
  const ownerHtml = renderEmailLayout({
    preheader: `New contact message from ${name}`,
    eyebrow: "Contact form",
    title: "New Message Received",
    intro: `${name} sent a message from the website contact form.`,
    children: [
      renderInfoBox(renderKeyValueRows([
        ["Name", name],
        ["Email", email],
        ["Subject", subject],
      ])),
      renderSectionTitle("Message"),
      `<div style="white-space:pre-wrap;color:${brand.text};font-size:15px;line-height:1.8;">${escapeHtml(message)}</div>`,
    ].join(""),
  });

  const customerHtml = renderEmailLayout({
    preheader: "We received your message",
    eyebrow: "Message received",
    title: "Thanks For Reaching Out",
    intro: `Hi ${name}, thanks for contacting ${brand.name}. Your message has been received and the team will reply as soon as possible.`,
    children: [
      renderInfoBox(`
        <div style="color:${brand.dim};font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:.1em;margin-bottom:8px;">Your message</div>
        <div style="color:${brand.ink};font-size:16px;font-weight:900;margin-bottom:10px;">${escapeHtml(subject)}</div>
        <div style="white-space:pre-wrap;color:${brand.text};font-size:14px;line-height:1.8;">${escapeHtml(message)}</div>
      `),
    ].join(""),
  });

  await Promise.all([
    sendMail({
      to: env.mail.ownerEmail,
      subject: `New contact message: ${subject}`,
      html: ownerHtml,
      text: [`New contact message`, `Name: ${name}`, `Email: ${email}`, `Subject: ${subject}`, "", message].join("\n"),
      replyTo: email,
    }),
    sendMail({
      to: email,
      subject: "We received your message - Moataz Hafez Nutrition",
      html: customerHtml,
      text: [`Hi ${name},`, "", "Thanks for contacting Moataz Hafez Nutrition. We received your message and will reply as soon as possible.", "", `Subject: ${subject}`, "", message].join("\n"),
    }),
  ]);
}

module.exports = {
  sendMail,
  sendCustomerPendingEmail,
  sendCustomerCompletedEmail,
  sendOwnerPurchaseEmail,
  sendDownloadEmail,
  sendContactEmails,
  isConfigured,
  escapeHtml,
  formatMoney,
  renderEmailLayout,
};
