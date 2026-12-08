import nodemailer from 'nodemailer';
import { env, isEmailConfigured } from '../config/env.js';
import { buildSignedInvoiceUrl, generateOrderInvoicePdfBuffer } from './pdf.service.js';

let cachedTransporter = null;

function getTransporter() {
  if (!isEmailConfigured()) return null;
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendOrderStatusEmail(order, settings, { newStatus, note } = {}) {
  if (!order?.customer_email) {
    return {
      sent: false,
      status: 'no_customer_email',
      recipient: null,
      message: 'Customer did not provide an email address at checkout.',
    };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return {
      sent: false,
      status: 'not_configured',
      recipient: order.customer_email,
      message: 'SMTP email credentials not configured in server/.env.',
    };
  }

  const businessName = settings?.business_name || "Vati's Crochet Corner";
  const statusLabel = newStatus || order.order_status;
  const trackUrl = `${env.clientUrl.replace(/\/$/, '')}/track-order?order=${encodeURIComponent(
    order.order_number
  )}`;
  const invoiceUrl = buildSignedInvoiceUrl(order.order_number);

  const itemsHtml = (order.items || [])
    .map(
      (it) =>
        `<tr>
          <td style="padding:8px 0;border-bottom:1px solid #E6D9F5;">${escapeHtml(it.product_name)} (${escapeHtml(it.selected_color || 'Standard')}) × ${it.quantity}</td>
          <td style="padding:8px 0;border-bottom:1px solid #E6D9F5;text-align:right;font-weight:600;">₹${Number(it.line_total_inr).toFixed(2)}</td>
        </tr>`
    )
    .join('');

  const trackingHtml = order.shipping?.tracking_number
    ? `<div style="margin:16px 0;padding:12px 16px;background:#FAF6FF;border:1px solid #E6D9F5;border-radius:12px;">
        <strong>Delivery Partner:</strong> ${escapeHtml(order.shipping.courier_name || 'Courier')}<br/>
        <strong>Tracking ID:</strong> ${escapeHtml(order.shipping.tracking_number)}
        ${
          order.shipping.tracking_url
            ? `<br/><a href="${escapeHtml(order.shipping.tracking_url)}" style="color:#76529C;font-weight:600;">Track Shipment →</a>`
            : ''
        }
      </div>`
    : '';

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#FFFBFF;border:1px solid #E6D9F5;border-radius:18px;overflow:hidden;color:#39313F;">
    <div style="background:linear-gradient(120deg,#76529C,#B69AD8);padding:24px 28px;color:#FFFFFF;">
      <h1 style="margin:0;font-size:22px;">${escapeHtml(businessName)}</h1>
      <p style="margin:6px 0 0;font-size:13px;opacity:0.92;">Order Update: ${escapeHtml(order.order_number)}</p>
    </div>
    <div style="padding:24px 28px;">
      <p style="margin-top:0;">Hi <strong>${escapeHtml(order.customer_name)}</strong>,</p>
      <p>Your handmade order <strong>${escapeHtml(order.order_number)}</strong> status is now:</p>
      <div style="display:inline-block;padding:8px 18px;background:#F4EEFB;color:#76529C;font-weight:700;border-radius:999px;font-size:14px;margin:4px 0 12px;">
        ${escapeHtml(statusLabel)}
      </div>
      ${note ? `<p style="font-size:13px;color:#6E6278;margin:4px 0 14px;">Note: ${escapeHtml(note)}</p>` : ''}
      ${trackingHtml}
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;">
        ${itemsHtml}
        <tr>
          <td style="padding:10px 0;font-weight:700;">Total Amount</td>
          <td style="padding:10px 0;text-align:right;font-weight:700;color:#76529C;">₹${Number(order.total_inr).toFixed(2)}</td>
        </tr>
      </table>
      <div style="margin-top:20px;">
        <a href="${trackUrl}" style="display:inline-block;padding:11px 22px;background:#76529C;color:#FFFFFF;text-decoration:none;border-radius:999px;font-size:13px;font-weight:600;">Track My Order</a>
        ${
          statusLabel === 'Delivered'
            ? `<a href="${invoiceUrl}" style="display:inline-block;margin-left:10px;padding:11px 22px;background:#F4EEFB;color:#76529C;text-decoration:none;border-radius:999px;font-size:13px;font-weight:600;">Download PDF Bill</a>`
            : ''
        }
      </div>
    </div>
  </div>`;

  try {
    const attachments = [];
    if (statusLabel === 'Delivered') {
      const pdfBuffer = await generateOrderInvoicePdfBuffer(order, settings);
      attachments.push({
        filename: `Invoice-${order.order_number}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      });
    }

    const info = await transporter.sendMail({
      from: env.smtp.from,
      to: order.customer_email,
      subject: `${businessName} — Order ${order.order_number} is ${statusLabel}`,
      html,
      attachments,
    });

    return {
      sent: true,
      status: 'sent',
      recipient: order.customer_email,
      messageId: info.messageId,
    };
  } catch (err) {
    return {
      sent: false,
      status: 'failed',
      recipient: order.customer_email,
      error: err.message,
    };
  }
}
