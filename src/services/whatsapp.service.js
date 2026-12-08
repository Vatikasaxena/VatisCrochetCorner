import { env, isWhatsAppCloudConfigured } from '../config/env.js';
import { WhatsappNotification } from '../models/index.js';
import {
  buildSignedInvoiceUrl,
  buildDeliveryPartnerUrl,
  generateOrderInvoicePdfBuffer,
} from './pdf.service.js';

export function buildCourierTrackingUrl(courierName, trackingNumber) {
  const c = String(courierName || '').toLowerCase();
  const id = encodeURIComponent(String(trackingNumber || '').trim());
  if (!id) return '';
  if (c.includes('delhivery')) return `https://www.delhivery.com/track-v2/package/${id}`;
  if (c.includes('india post') || c.includes('indiapost') || c.includes('speed post')) {
    return 'https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx';
  }
  if (c.includes('dtdc')) return `https://www.dtdc.in/trace.asp?strCnno=${id}`;
  if (c.includes('bluedart') || c.includes('blue dart')) return `https://www.bluedart.com/tracking`;
  if (c.includes('xpressbees')) return `https://www.xpressbees.com/track?awb=${id}`;
  if (c.includes('ecom')) return `https://ecomexpress.in/tracking/?awb_field=${id}`;
  if (c.includes('shiprocket')) return `https://www.shiprocket.in/shipment-tracking/`;
  return '';
}

export function buildRiderShareDetails(order, riderPhone) {
  const deliveryLink = buildDeliveryPartnerUrl(order.order_number);
  const addressParts = [
    order.shipping_address,
    order.landmark ? `Near ${order.landmark}` : null,
    order.city,
    order.state,
    order.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const text = [
    `Delivery Task — Vati's Crochet Corner`,
    `Order: ${order.order_number}`,
    `Customer: ${order.customer_name} (${order.customer_phone})`,
    `Address: ${addressParts}`,
    '',
    `Open this link when handing over the parcel to mark it Delivered:`,
    deliveryLink,
  ].join('\n');

  const cleanRider = riderPhone ? formatCustomerWhatsappDigits(riderPhone) : '';
  return {
    deliveryLink,
    riderWhatsappUrl: cleanRider
      ? `https://wa.me/${cleanRider}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`,
    messageText: text,
  };
}

function formatInrPlain(val) {
  const n = Number(val || 0);
  return `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

export function formatCustomerWhatsappDigits(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildUpiPaymentUri({ upiId, payeeName, amount, orderNumber }) {
  const pa = encodeURIComponent(upiId || env.store.upiId);
  const pn = encodeURIComponent(payeeName || env.store.upiPayeeName);
  const tr = encodeURIComponent(orderNumber);
  const tn = encodeURIComponent(`Order ${orderNumber}`);
  const am = Number(amount || 0).toFixed(2);
  return `upi://pay?pa=${pa}&pn=${pn}&tr=${tr}&tn=${tn}&am=${am}&cu=INR`;
}

export function formatBusinessOrderMessage(order) {
  const items = order.items || [];
  const productLines = items.map(
    (item, index) =>
      `${index + 1}. ${item.product_name}${
        item.selected_color ? ` (${item.selected_color})` : ''
      } – ${formatInrPlain(item.unit_price_inr)} × ${item.quantity}`
  );

  const addressParts = [
    order.shipping_address,
    order.landmark ? `Near ${order.landmark}` : null,
    order.city,
    order.state,
    order.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const lines = [
    "NEW ORDER – VATI'S CROCHET CORNER",
    '',
    `Order Number: ${order.order_number}`,
    '',
    `Customer: ${order.customer_name}`,
    `Phone: ${order.customer_phone}`,
    '',
    'Products:',
    ...productLines,
    '',
    `Subtotal: ${formatInrPlain(order.subtotal_inr)}`,
    `Shipping: ${Number(order.delivery_charge_inr) === 0 ? 'FREE' : formatInrPlain(order.delivery_charge_inr)}`,
  ];

  if (Number(order.discount_inr) > 0) {
    lines.push(
      `Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}: -${formatInrPlain(order.discount_inr)}`
    );
  }
  if (Number(order.tax_inr) > 0) {
    lines.push(`Tax: ${formatInrPlain(order.tax_inr)}`);
  }

  lines.push(
    `Total: ${formatInrPlain(order.total_inr)}`,
    `Payment: UPI (${order.payment_status})${order.upi_utr ? ` • UTR: ${order.upi_utr}` : ''}`,
    `Order Date: ${new Date(order.created_at || Date.now()).toLocaleString('en-IN')}`,
    '',
    `Address: ${addressParts}`,
    '',
    'Please verify UPI payment and process this order.'
  );

  return lines.join('\n');
}

export function formatCustomerConfirmationMessage(order) {
  const items = order.items || [];
  const summary = items
    .map((it) => `• ${it.product_name} (${it.selected_color || 'Standard'}) × ${it.quantity}`)
    .join('\n');

  return [
    `Hi Vati's Crochet Corner! I have placed Order ${order.order_number} via UPI.`,
    '',
    summary,
    '',
    `Total Amount: ${formatInrPlain(order.total_inr)}`,
    order.upi_utr ? `UPI UTR Ref: ${order.upi_utr}` : 'I am completing the UPI payment now.',
    `Name: ${order.customer_name}`,
    `Phone: ${order.customer_phone}`,
  ].join('\n');
}

export function buildClickToChatUrl(phone, text) {
  const cleanPhone = String(phone || env.store.whatsappNumber).replace(/[^\d]/g, '');
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

async function sendCloudTextMessage(recipientPhone, text) {
  const endpoint = `https://graph.facebook.com/${env.whatsappCloud.apiVersion}/${env.whatsappCloud.phoneNumberId}/messages`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsappCloud.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipientPhone,
      type: 'text',
      text: { preview_url: false, body: text },
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || `HTTP ${response.status}`);
  }
  return data?.messages?.[0]?.id || null;
}

/**
 * Notify Business WhatsApp on new order placement.
 */
export async function dispatchBusinessOrderNotification(order, businessWhatsappNumber) {
  const recipientPhone = String(businessWhatsappNumber || env.store.whatsappNumber).replace(/[^\d]/g, '');
  const messageBody = formatBusinessOrderMessage(order);
  const customerConfirmMessage = formatCustomerConfirmationMessage(order);

  const businessNotifyUrl = buildClickToChatUrl(recipientPhone, messageBody);
  const customerConfirmUrl = buildClickToChatUrl(recipientPhone, customerConfirmMessage);

  if (!isWhatsAppCloudConfigured()) {
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: recipientPhone,
      channel: 'click_to_chat_fallback',
      delivery_status: 'fallback_link_only',
      message_body: messageBody,
      error_message:
        'WHATSAPP_CLOUD_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID not configured; click-to-chat fallback generated.',
    });

    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: false,
      recipient_phone: recipientPhone,
      businessNotifyUrl,
      customerConfirmUrl,
      messageBody,
    };
  }

  try {
    const providerMsgId = await sendCloudTextMessage(recipientPhone, messageBody);
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: recipientPhone,
      channel: 'cloud_api',
      delivery_status: 'sent',
      message_body: messageBody,
      provider_message_id: providerMsgId,
    });

    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: true,
      provider_message_id: providerMsgId,
      recipient_phone: recipientPhone,
      businessNotifyUrl,
      customerConfirmUrl,
      messageBody,
    };
  } catch (err) {
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: recipientPhone,
      channel: 'cloud_api',
      delivery_status: 'failed',
      message_body: messageBody,
      error_message: String(err.message || err).slice(0, 480),
    });
    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: false,
      error: err.message,
      recipient_phone: recipientPhone,
      businessNotifyUrl,
      customerConfirmUrl,
      messageBody,
    };
  }
}

/**
 * When Admin marks an order as Delivered, send the PDF Invoice Bill to the customer's WhatsApp.
 * Uses Cloud API document upload if configured; otherwise generates a signed PDF download link + WhatsApp click-to-chat URL.
 */
export async function dispatchDeliveredBillToCustomer(order, settings) {
  const customerPhone = formatCustomerWhatsappDigits(order.customer_phone);
  const invoiceDownloadUrl = buildSignedInvoiceUrl(order.order_number);
  const businessName = settings?.business_name || "Vati's Crochet Corner";

  const messageBody = [
    `Hi ${order.customer_name}! Your handmade order *${order.order_number}* from *${businessName}* has been *Delivered*!`,
    '',
    `Total Paid: ${formatInrPlain(order.total_inr)}`,
    `Download your PDF Bill / Invoice here:`,
    invoiceDownloadUrl,
    '',
    'Thank you for supporting our handmade crochet studio!',
  ].join('\n');

  const customerWhatsappUrl = buildClickToChatUrl(customerPhone, messageBody);

  if (!isWhatsAppCloudConfigured()) {
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: customerPhone,
      channel: 'click_to_chat_fallback',
      delivery_status: 'fallback_link_only',
      message_body: messageBody,
      error_message:
        'Order Delivered bill ready; WhatsApp Cloud API not configured so click-to-chat PDF bill link generated.',
    });

    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: false,
      recipient_phone: customerPhone,
      customerWhatsappUrl,
      invoiceDownloadUrl,
      messageBody,
    };
  }

  try {
    // Upload PDF buffer directly to WhatsApp Media API & send as a real PDF Document
    const pdfBuffer = await generateOrderInvoicePdfBuffer(order, settings);
    const formData = new FormData();
    formData.append('messaging_product', 'whatsapp');
    formData.append(
      'file',
      new Blob([pdfBuffer], { type: 'application/pdf' }),
      `Invoice-${order.order_number}.pdf`
    );

    const mediaRes = await fetch(
      `https://graph.facebook.com/${env.whatsappCloud.apiVersion}/${env.whatsappCloud.phoneNumberId}/media`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.whatsappCloud.token}` },
        body: formData,
      }
    );
    const mediaData = await mediaRes.json();
    if (!mediaRes.ok || !mediaData?.id) {
      throw new Error(mediaData?.error?.message || `Media upload failed (${mediaRes.status})`);
    }

    const msgRes = await fetch(
      `https://graph.facebook.com/${env.whatsappCloud.apiVersion}/${env.whatsappCloud.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.whatsappCloud.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: customerPhone,
          type: 'document',
          document: {
            id: mediaData.id,
            filename: `Invoice-${order.order_number}.pdf`,
            caption: `Your Order ${order.order_number} from ${businessName} has been Delivered! Here is your PDF bill.`,
          },
        }),
      }
    );
    const msgData = await msgRes.json();
    if (!msgRes.ok) {
      throw new Error(msgData?.error?.message || `Document send failed (${msgRes.status})`);
    }

    const providerMsgId = msgData?.messages?.[0]?.id || null;
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: customerPhone,
      channel: 'cloud_api',
      delivery_status: 'sent',
      message_body: messageBody,
      provider_message_id: providerMsgId,
    });

    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: true,
      provider_message_id: providerMsgId,
      recipient_phone: customerPhone,
      customerWhatsappUrl,
      invoiceDownloadUrl,
      messageBody,
    };
  } catch (err) {
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: customerPhone,
      channel: 'cloud_api',
      delivery_status: 'failed',
      message_body: messageBody,
      error_message: String(err.message || err).slice(0, 480),
    });

    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: false,
      error: err.message,
      recipient_phone: customerPhone,
      customerWhatsappUrl,
      invoiceDownloadUrl,
      messageBody,
    };
  }
}

/**
 * Sends a WhatsApp status update to the customer whenever Admin updates order status.
 * Uses Cloud API if configured, otherwise returns a ready 1-click WhatsApp link.
 */
export async function dispatchOrderStatusUpdateToCustomer(order, settings, { newStatus, note } = {}) {
  if (newStatus === 'Delivered') {
    return dispatchDeliveredBillToCustomer(order, settings);
  }

  const customerPhone = formatCustomerWhatsappDigits(order.customer_phone);
  const businessName = settings?.business_name || "Vati's Crochet Corner";
  const trackUrl = `${env.clientUrl.replace(/\/$/, '')}/track-order?order=${encodeURIComponent(
    order.order_number
  )}`;

  const lines = [
    `Hi ${order.customer_name}! Update on your *${businessName}* order *${order.order_number}*:`,
    '',
    `New Status: *${newStatus}*`,
  ];
  if (note) lines.push(`Note: ${note}`);
  if (order.shipping?.courier_name) {
    lines.push(`Delivery Partner: ${order.shipping.courier_name}`);
  }
  if (order.shipping?.tracking_number) {
    lines.push(`Tracking ID: ${order.shipping.tracking_number}`);
  }
  if (order.shipping?.tracking_url) {
    lines.push(`Courier Tracking Link: ${order.shipping.tracking_url}`);
  }
  lines.push('', `Track Order Live: ${trackUrl}`);

  const messageBody = lines.join('\n');
  const customerWhatsappUrl = buildClickToChatUrl(customerPhone, messageBody);

  if (!isWhatsAppCloudConfigured()) {
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: customerPhone,
      channel: 'click_to_chat_fallback',
      delivery_status: 'fallback_link_only',
      message_body: messageBody,
      error_message: `Status "${newStatus}" click-to-chat link generated (Cloud API not configured).`,
    });
    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: false,
      recipient_phone: customerPhone,
      customerWhatsappUrl,
      messageBody,
    };
  }

  try {
    const providerMsgId = await sendCloudTextMessage(customerPhone, messageBody);
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: customerPhone,
      channel: 'cloud_api',
      delivery_status: 'sent',
      message_body: messageBody,
      provider_message_id: providerMsgId,
    });
    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: true,
      provider_message_id: providerMsgId,
      recipient_phone: customerPhone,
      customerWhatsappUrl,
      messageBody,
    };
  } catch (err) {
    const log = await WhatsappNotification.create({
      order_id: order.id,
      recipient_phone: customerPhone,
      channel: 'cloud_api',
      delivery_status: 'failed',
      message_body: messageBody,
      error_message: String(err.message || err).slice(0, 480),
    });
    return {
      channel: log.channel,
      delivery_status: log.delivery_status,
      automatically_sent: false,
      error: err.message,
      recipient_phone: customerPhone,
      customerWhatsappUrl,
      messageBody,
    };
  }
}
