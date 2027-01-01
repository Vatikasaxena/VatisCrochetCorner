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

function formatPaymentMethodLabel(method) {
  switch (String(method || '').toLowerCase()) {
    case 'cod':
      return 'Cash on Delivery';
    case 'razorpay':
    case 'online_optional':
      return 'Razorpay (Online)';
    case 'whatsapp_pay':
      return 'WhatsApp Pay';
    case 'upi':
    case 'manual_upi':
    default:
      return 'UPI';
  }
}

function renderOrderInvoiceDoc(doc, order, settings) {
  const leftX = 48;
  const contentWidth = 499; // A4 (595.28pt) - 2 * 48pt margins
  const rightColX = 350;
  const rightColWidth = leftX + contentWidth - rightColX; // 197pt
  const pageBottomLimit = doc.page.height - 72;

  // Header Banner
  doc.rect(0, 0, doc.page.width, 98).fill('#F4EEFB');
  doc
    .fillColor('#76529C')
    .fontSize(20)
    .font('Helvetica-Bold')
    .text(settings?.business_name || "Vati's Crochet Corner", leftX, 26, { width: 290 });
  doc
    .fillColor('#39313F')
    .fontSize(9.5)
    .font('Helvetica')
    .text(settings?.tagline || 'Handmade With Love, Crafted With Care.', leftX, 54, { width: 290 })
    .text(
      `Phone: +91 ${settings?.phone || '9310917731'}  |  Email: ${settings?.email || 'saxenavati@gmail.com'}`,
      leftX,
      69,
      { width: 290 }
    );

  doc
    .fillColor('#76529C')
    .fontSize(15)
    .font('Helvetica-Bold')
    .text('ORDER INVOICE / BILL', rightColX, 28, { width: rightColWidth, align: 'right' });
  doc
    .fillColor('#39313F')
    .fontSize(9.5)
    .font('Helvetica')
    .text(`Order #: ${order.order_number}`, rightColX, 52, { width: rightColWidth, align: 'right' })
    .text(`Date: ${new Date(order.created_at || Date.now()).toLocaleDateString('en-IN')}`, rightColX, 67, {
      width: rightColWidth,
      align: 'right',
    });

  // Dynamic Two-Column Customer & Payment Details (prevents wrapping overlap)
  const blockStartY = 120;
  const leftColWidth = 280;
  let leftY = blockStartY;

  const drawLeftLine = (text, opts = {}) => {
    if (!text) return;
    const width = opts.width || leftColWidth;
    doc.font(opts.font || 'Helvetica').fontSize(opts.size || 9.5).fillColor(opts.color || '#39313F');
    doc.text(text, leftX, leftY, { width });
    leftY += doc.heightOfString(text, { width }) + (opts.gap ?? 4);
  };

  drawLeftLine('Billed & Shipped To:', { font: 'Helvetica-Bold', size: 11, gap: 6 });
  drawLeftLine(String(order.customer_name || '-'));
  drawLeftLine(`Phone: ${order.customer_phone || '-'}`);
  if (order.customer_email) {
    drawLeftLine(`Email: ${order.customer_email}`);
  }
  const fullAddress = `${order.shipping_address || ''}${order.landmark ? ` (Near ${order.landmark})` : ''}`.trim();
  if (fullAddress) {
    drawLeftLine(fullAddress, { gap: 4 });
  }
  drawLeftLine(`${order.city || ''}, ${order.state || ''} - ${order.pincode || ''}`.trim());

  let rightY = blockStartY;
  const drawRightLine = (text, opts = {}) => {
    if (!text) return;
    doc.font(opts.font || 'Helvetica').fontSize(opts.size || 9.5).fillColor(opts.color || '#39313F');
    doc.text(text, rightColX, rightY, { width: rightColWidth });
    rightY += doc.heightOfString(text, { width: rightColWidth }) + (opts.gap ?? 4);
  };

  drawRightLine('Payment & Order Info:', { font: 'Helvetica-Bold', size: 11, gap: 6 });
  drawRightLine(`Order Status: ${order.order_status || '-'}`);
  drawRightLine(`Payment Method: ${formatPaymentMethodLabel(order.payment_method)}`);
  drawRightLine(`Payment Status: ${order.payment_status || '-'}`);
  if (order.upi_utr) {
    drawRightLine(`UPI UTR Ref: ${order.upi_utr}`);
  }
  if (order.shipping?.courier_name) {
    drawRightLine(`Delivery Partner: ${order.shipping.courier_name}`);
  }
  if (order.shipping?.tracking_number) {
    drawRightLine(`Tracking #: ${order.shipping.tracking_number}`);
  }

  let y = Math.max(leftY, rightY, 228) + 18;

  const drawTableHeader = () => {
    doc.rect(leftX, y, contentWidth, 24).fill('#76529C');
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('SKU', 56, y + 7, { width: 75 })
      .text('Product', 135, y + 7, { width: 205 })
      .text('Qty', 345, y + 7, { width: 40, align: 'right' })
      .text('Unit Price', 395, y + 7, { width: 65, align: 'right' })
      .text('Total', 470, y + 7, { width: 68, align: 'right' });
    y += 30;
    doc.fillColor('#39313F').font('Helvetica').fontSize(9.5);
  };

  const drawFooter = () => {
    doc
      .fillColor('#6E6278')
      .font('Helvetica')
      .fontSize(9)
      .text(
        "Thank you for shopping with Vati's Crochet Corner — Handmade With Love, Crafted With Care.",
        leftX,
        doc.page.height - 54,
        { align: 'center', width: contentWidth, lineBreak: false }
      );
  };

  drawTableHeader();

  for (const item of order.items || []) {
    const skuText = String(item.product_sku || '-');
    const nameText = `${item.product_name || ''}${item.selected_color ? ` (${item.selected_color})` : ''}`;
    doc.font('Helvetica').fontSize(9.5);
    const skuHeight = doc.heightOfString(skuText, { width: 75 });
    const nameHeight = doc.heightOfString(nameText, { width: 205 });
    const rowHeight = Math.max(skuHeight, nameHeight, 12) + 10;

    if (y + rowHeight > pageBottomLimit) {
      drawFooter();
      doc.addPage();
      y = 48;
      drawTableHeader();
    }

    doc.fillColor('#39313F').font('Helvetica').fontSize(9.5);
    doc.text(skuText, 56, y, { width: 75 });
    doc.text(nameText, 135, y, { width: 205 });
    doc.text(String(item.quantity), 345, y, { width: 40, align: 'right' });
    doc.text(money(item.unit_price_inr), 395, y, { width: 65, align: 'right' });
    doc.text(money(item.line_total_inr), 470, y, { width: 68, align: 'right' });

    y += rowHeight;
    doc.moveTo(leftX, y - 4).lineTo(leftX + contentWidth, y - 4).strokeColor('#E6D9F5').stroke();
  }

  // Reserve room for totals block before page bottom
  const totalsRowCount =
    3 + (Number(order.discount_inr) > 0 ? 1 : 0) + (Number(order.tax_inr) > 0 ? 1 : 0);
  const estimatedTotalsHeight = totalsRowCount * 20 + 24;
  if (y + estimatedTotalsHeight > pageBottomLimit) {
    drawFooter();
    doc.addPage();
    y = 48;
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

  drawFooter();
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
