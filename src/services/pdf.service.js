import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';

function money(val) {
  return `Rs. ${Number(val || 0).toFixed(2)}`;
}

export function signInvoiceToken(orderNumber) {
  return crypto
    .createHmac('sha256', env.jwt.secret)
    .update(`invoice:${String(orderNumber).trim().toUpperCase()}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyInvoiceToken(orderNumber, sig) {
  if (!orderNumber || !sig) return false;
  const expected = signInvoiceToken(orderNumber);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(sig));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function buildSignedInvoiceUrl(orderNumber) {
  const base = env.publicApiUrl.replace(/\/$/, '');
  const sig = signInvoiceToken(orderNumber);
  return `${base}/api/orders/${encodeURIComponent(orderNumber)}/invoice.pdf?sig=${sig}`;
}

export function signDeliveryToken(orderNumber) {
  return crypto
    .createHmac('sha256', env.jwt.secret)
    .update(`delivery:${String(orderNumber).trim().toUpperCase()}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyDeliveryToken(orderNumber, token) {
  if (!orderNumber || !token) return false;
  const expected = signDeliveryToken(orderNumber);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function buildDeliveryPartnerUrl(orderNumber) {
  const base = env.clientUrl.replace(/\/$/, '');
  const token = signDeliveryToken(orderNumber);
  return `${base}/delivery/${encodeURIComponent(orderNumber)}?token=${token}`;
}

export function toCsvString(headers, rows) {
  const escapeCell = (v) => {
    const str = String(v ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const headerLine = headers.map(escapeCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCell).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}

function renderOrderInvoiceDoc(doc, order, settings) {
  doc.rect(0, 0, doc.page.width, 96).fill('#F4EEFB');
  doc
    .fillColor('#76529C')
    .fontSize(22)
    .font('Helvetica-Bold')
    .text(settings?.business_name || "Vati's Crochet Corner", 48, 28);
  doc
    .fillColor('#39313F')
    .fontSize(10)
    .font('Helvetica')
    .text(settings?.tagline || 'Handmade With Love, Crafted With Care.', 48, 55)
    .text(
      `Phone: +91 ${settings?.phone || '9310917731'}  |  Email: ${settings?.email || 'saxenavati@gmail.com'}`,
      48,
      70
    );

  doc
    .fillColor('#76529C')
    .fontSize(16)
    .font('Helvetica-Bold')
    .text('ORDER INVOICE / BILL', 380, 32, { align: 'right' });
  doc
    .fillColor('#39313F')
    .fontSize(10)
    .font('Helvetica')
    .text(`Order #: ${order.order_number}`, 380, 54, { align: 'right' })
    .text(`Date: ${new Date(order.created_at || Date.now()).toLocaleDateString('en-IN')}`, 380, 69, {
      align: 'right',
    });

  let y = 120;
  doc.fillColor('#39313F').fontSize(11).font('Helvetica-Bold').text('Billed & Shipped To:', 48, y);
  doc
    .font('Helvetica')
    .fontSize(10)
    .text(order.customer_name, 48, y + 18)
    .text(`Phone: ${order.customer_phone}`, 48, y + 33)
    .text(order.customer_email ? `Email: ${order.customer_email}` : '', 48, y + 48)
    .text(
      `${order.shipping_address}${order.landmark ? ` (Near ${order.landmark})` : ''}`,
      48,
      y + 63,
      { width: 280 }
    )
    .text(`${order.city}, ${order.state} - ${order.pincode}`, 48, y + 92);

  doc.font('Helvetica-Bold').fontSize(11).text('Payment & Order Info:', 350, y);
  doc
    .font('Helvetica')
    .fontSize(10)
    .text(`Order Status: ${order.order_status}`, 350, y + 18)
    .text(`Payment Method: UPI (${settings?.upi_id || env.store.upiId})`, 350, y + 33)
    .text(`Payment Status: ${order.payment_status}`, 350, y + 48);

  if (order.upi_utr) {
    doc.text(`UPI UTR Ref: ${order.upi_utr}`, 350, y + 63);
  }
  if (order.shipping?.courier_name) {
    doc.text(`Delivery Partner: ${order.shipping.courier_name}`, 350, y + 78);
  }
  if (order.shipping?.tracking_number) {
    doc.text(`Tracking #: ${order.shipping.tracking_number}`, 350, y + 93);
  }

  y = 248;
  doc.rect(48, y, 499, 24).fill('#76529C');
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .text('SKU', 56, y + 7)
    .text('Product', 135, y + 7)
    .text('Qty', 345, y + 7, { width: 40, align: 'right' })
    .text('Unit Price', 395, y + 7, { width: 65, align: 'right' })
    .text('Total', 470, y + 7, { width: 68, align: 'right' });

  y += 30;
  doc.fillColor('#39313F').font('Helvetica').fontSize(9.5);

  for (const item of order.items || []) {
    doc.text(item.product_sku || '-', 56, y, { width: 75 });
    doc.text(
      `${item.product_name}${item.selected_color ? ` (${item.selected_color})` : ''}`,
      135,
      y,
      { width: 205 }
    );
    doc.text(String(item.quantity), 345, y, { width: 40, align: 'right' });
    doc.text(money(item.unit_price_inr), 395, y, { width: 65, align: 'right' });
    doc.text(money(item.line_total_inr), 470, y, { width: 68, align: 'right' });
    y += 22;
    doc.moveTo(48, y - 4).lineTo(547, y - 4).strokeColor('#E6D9F5').stroke();
  }

  y += 12;
  const drawTotalRow = (label, value, bold = false) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 10);
    doc.fillColor(bold ? '#76529C' : '#39313F');
    doc.text(label, 350, y, { width: 110, align: 'right' });
    doc.text(value, 470, y, { width: 68, align: 'right' });
    y += 18;
  };

  drawTotalRow('Subtotal:', money(order.subtotal_inr));
  drawTotalRow(
    'Shipping:',
    Number(order.delivery_charge_inr) === 0 ? 'FREE' : money(order.delivery_charge_inr)
  );
  if (Number(order.discount_inr) > 0) {
    drawTotalRow(`Discount (${order.coupon_code || ''}):`, `-${money(order.discount_inr)}`);
  }
  if (Number(order.tax_inr) > 0) {
    drawTotalRow('Tax:', money(order.tax_inr));
  }
  drawTotalRow('Grand Total:', money(order.total_inr), true);

  doc
    .fillColor('#6E6278')
    .font('Helvetica')
    .fontSize(9)
    .text(
      "Thank you for shopping with Vati's Crochet Corner — Handmade With Love, Crafted With Care.",
      48,
      760,
      { align: 'center', width: 499 }
    );
}

export function generateOrderInvoicePdfBuffer(order, settings) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    renderOrderInvoiceDoc(doc, order, settings);
    doc.end();
  });
}

export function streamOrderInvoicePdf(res, order, settings) {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Invoice-${order.order_number}.pdf"`);
  doc.pipe(res);
  renderOrderInvoiceDoc(doc, order, settings);
  doc.end();
}

export function streamReportPdf(res, title, headers, rows, filename) {
  const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);

  doc.fillColor('#76529C').font('Helvetica-Bold').fontSize(18).text(title, 36, 32);
  doc
    .fillColor('#6E6278')
    .font('Helvetica')
    .fontSize(9)
    .text(`Vati's Crochet Corner • Generated on ${new Date().toLocaleString('en-IN')}`, 36, 54);

  let y = 80;
  const colWidth = Math.floor((doc.page.width - 72) / headers.length);

  const drawHeader = () => {
    doc.rect(36, y, doc.page.width - 72, 22).fill('#76529C');
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
    headers.forEach((h, i) => {
      doc.text(String(h), 40 + i * colWidth, y + 6, { width: colWidth - 6, ellipsis: true });
    });
    y += 26;
  };

  drawHeader();
  doc.font('Helvetica').fontSize(8.5).fillColor('#39313F');

  for (const row of rows) {
    if (y > doc.page.height - 50) {
      doc.addPage();
      y = 40;
      drawHeader();
      doc.font('Helvetica').fontSize(8.5).fillColor('#39313F');
    }
    row.forEach((cell, i) => {
      doc.text(String(cell ?? ''), 40 + i * colWidth, y, { width: colWidth - 6, ellipsis: true });
    });
    y += 18;
    doc.moveTo(36, y - 3).lineTo(doc.page.width - 36, y - 3).strokeColor('#E6D9F5').stroke();
  }

  doc.end();
}
