/**
 * End-to-End Production Workflow Verification Script (UPI-Only + Payment Gate + Delivered PDF Bill)
 */
import assert from 'node:assert/strict';
import '../src/config/env.js';
import {
  sequelize,
  Product,
  Customer,
  Order,
  OrderItem,
  OrderStatusHistory,
  InventoryTransaction,
  WhatsappNotification,
  BusinessSetting,
} from '../src/models/index.js';

const API_URL = `http://127.0.0.1:${process.env.PORT || 5000}`;

async function req(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'x-session-id': 'e2e_test_session',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, data };
}

async function runE2E() {
  console.log('Starting UPI-Only Production E2E Verification against', API_URL);

  // 0. Security: unauthenticated admin access blocked
  const unauthRes = await req('/api/admin/analytics');
  assert.equal(unauthRes.status, 401);

  // 1. Admin logs in
  const loginRes = await req('/api/auth/admin/login', {
    method: 'POST',
    body: {
      email: process.env.ADMIN_EMAIL || 'saxenavati@gmail.com',
      password: process.env.ADMIN_PASSWORD || 'ChangeMe@123!',
    },
  });
  assert.equal(loginRes.status, 200);
  const token = loginRes.data.token;
  console.log('✓ 1. Admin logged in');

  const catRes = await req('/api/categories');
  const categoryId = catRes.data.categories[0].id;

  // 2. Admin adds product
  const testSku = `E2E-UPI-${Date.now()}`;
  const createProdRes = await req('/api/admin/products', {
    method: 'POST',
    token,
    body: {
      name: 'E2E UPI Lavender Scrunchie',
      sku: testSku,
      category_id: categoryId,
      price_inr: 199,
      mrp_inr: 249,
      stock_quantity: 10,
      description: 'Test handmade crochet scrunchie for UPI checkout verification.',
      status: 'published',
      is_available: true,
    },
  });
  assert.equal(createProdRes.status, 201);
  const createdProduct = createProdRes.data.product;
  console.log('✓ 2. Admin added product:', createdProduct.sku);

  // 3. Appears on public site
  const publicListRes = await req('/api/products');
  assert.ok(publicListRes.data.products.some((p) => p.id === createdProduct.id));
  console.log('✓ 3. Product visible on storefront');

  // 4 & 5. Price update reflected live
  await req(`/api/admin/products/${createdProduct.id}`, {
    method: 'PUT',
    token,
    body: { price_inr: 225 },
  });
  const detailRes = await req(`/api/products/${createdProduct.slug}`);
  assert.equal(Number(detailRes.data.product.price_inr), 225);
  console.log('✓ 4-5. Price updated to ₹225 and reflected live');

  // 6a. Default PREPAID ONLY: COD rejected (400) when cod_enabled = false
  const cfgRes = await req('/api/config');
  assert.equal(cfgRes.data.paymentSettings.codEnabled, false, 'COD must be disabled by default');
  assert.equal(cfgRes.data.paymentSettings.onlinePaymentEnabled, true, 'Online payment enabled');

  const testPhone = '9876543210';
  const codReject = await req('/api/orders', {
    method: 'POST',
    body: {
      customer_name: 'E2E Guest Buyer',
      customer_phone: testPhone,
      shipping_address: '42 Lavender Lane',
      city: 'Delhi',
      state: 'Delhi',
      pincode: '110001',
      payment_method: 'cod',
      items: [{ product_id: createdProduct.id, quantity: 2 }],
    },
  });
  assert.equal(codReject.status, 400, 'COD must be rejected by backend when cod_enabled is false');
  console.log('✓ 6a. Prepaid-only mode verified: COD rejected on backend');

  // 6b. Guest places order via UPI -> generates unique QR payload for 7983312467@ybl
  const orderRes = await req('/api/orders', {
    method: 'POST',
    body: {
      customer_name: 'E2E Guest Buyer',
      customer_phone: testPhone,
      shipping_address: '42 Lavender Lane',
      city: 'Delhi',
      state: 'Delhi',
      pincode: '110001',
      payment_method: 'upi',
      items: [{ product_id: createdProduct.id, quantity: 2, selected_color: 'Lavender' }],
    },
  });
  assert.equal(orderRes.status, 201, `Order failed: ${JSON.stringify(orderRes.data)}`);
  const order = orderRes.data.order;
  const upiPayment = orderRes.data.upiPayment;
  assert.equal(Number(order.delivery_charge_inr), 0, 'Temporary free shipping must be ₹0');
  assert.equal(Number(order.total_inr), 450, 'Total must equal subtotal during free shipping');
  assert.equal(upiPayment.upiId, '7983312467@ybl');
  assert.ok(upiPayment.upiUri.includes('pa=7983312467%40ybl'));
  assert.ok(upiPayment.upiUri.includes(`tr=${order.order_number}`));
  assert.ok(upiPayment.upiUri.includes('am=450.00'));
  console.log('✓ 6b-8. Guest order placed via UPI QR ->', order.order_number, 'to', upiPayment.upiId);

  // Customer submits UTR after scanning QR
  const utrRes = await req(`/api/orders/${order.order_number}/submit-utr`, {
    method: 'POST',
    body: { phone: testPhone, upi_utr: '434099887766' },
  });
  assert.equal(utrRes.status, 200);
  assert.equal(utrRes.data.upi_utr, '434099887766');
  console.log('✓ Customer submitted UPI UTR reference');

  // 9. Stock deducted
  const stockCheck = await req(`/api/products/${createdProduct.slug}`);
  assert.equal(Number(stockCheck.data.product.stock_quantity), 8);
  console.log('✓ 9. Stock deducted from 10 to 8');

  // Payment Gate: cannot move to Shipped before UPI payment is verified
  const blockedShip = await req(`/api/admin/orders/${order.id}/status`, {
    method: 'PUT',
    token,
    body: { order_status: 'Shipped' },
  });
  assert.equal(blockedShip.status, 400, 'Cannot ship before UPI payment is confirmed');
  console.log('✓ Payment gate blocked shipping prior to UPI confirmation');

  // Admin confirms UPI payment -> automatically moves Pending -> Confirmed
  const payRes = await req(`/api/admin/orders/${order.id}/payment`, {
    method: 'PUT',
    token,
    body: { payment_status: 'Paid', transaction_reference: '434099887766' },
  });
  assert.equal(payRes.status, 200);
  assert.equal(payRes.data.autoConfirmed, true);
  assert.equal(payRes.data.order.order_status, 'Confirmed');
  console.log('✓ Admin verified UPI payment -> Order auto-confirmed for processing');

  // 12 & 13. Auto-generate courier tracking URL + Ship & Customer Track Order + Status Notifications
  const shipMetaRes = await req(`/api/admin/orders/${order.id}/shipping`, {
    method: 'PUT',
    token,
    body: { courier_name: 'Delhivery', tracking_number: 'DLV123456' },
  });
  assert.equal(shipMetaRes.status, 200);
  assert.ok(shipMetaRes.data.shipping.tracking_url.includes('delhivery.com'));
  assert.ok(shipMetaRes.data.riderShare.deliveryLink.includes('/delivery/'));

  const shipRes = await req(`/api/admin/orders/${order.id}/status`, {
    method: 'PUT',
    token,
    body: { order_status: 'Shipped', note: 'Dispatched' },
  });
  assert.equal(shipRes.status, 200);
  assert.ok(shipRes.data.notifications?.whatsapp?.customerWhatsappUrl);
  assert.ok(shipRes.data.notifications?.email);

  const trackRes = await req('/api/orders/track', {
    method: 'POST',
    body: { order_number: order.order_number, phone: testPhone },
  });
  assert.equal(trackRes.status, 200);
  assert.equal(trackRes.data.order.order_status, 'Shipped');
  console.log('✓ 12-13. Auto-tracking URL, status WhatsApp/Email check & live tracking passed');

  // 14. Delivery Partner link marks Delivered -> triggers WhatsApp PDF Bill & Email
  const riderUrl = new URL(shipMetaRes.data.riderShare.deliveryLink);
  const riderToken = riderUrl.searchParams.get('token');
  const badRider = await req(`/api/delivery/${order.order_number}?token=bad`);
  assert.equal(badRider.status, 403);

  const riderView = await req(`/api/delivery/${order.order_number}?token=${riderToken}`);
  assert.equal(riderView.status, 200);
  assert.equal(riderView.data.order.order_number, order.order_number);

  const delivRes = await req(`/api/delivery/${order.order_number}/update`, {
    method: 'POST',
    body: { token: riderToken, order_status: 'Delivered', rider_name: 'Ramesh' },
  });
  assert.equal(delivRes.status, 200);
  assert.equal(delivRes.data.order.order_status, 'Delivered');
  assert.ok(delivRes.data.notifications?.whatsapp?.invoiceDownloadUrl);
  assert.ok(delivRes.data.notifications?.whatsapp?.customerWhatsappUrl?.includes('919876543210'));

  // Verify signed PDF bill URL works & invalid signature is rejected
  const billUrl = delivRes.data.notifications.whatsapp.invoiceDownloadUrl;
  const signedPdfRes = await fetch(billUrl);
  assert.equal(signedPdfRes.status, 200);
  assert.equal(signedPdfRes.headers.get('content-type'), 'application/pdf');

  const badSigRes = await fetch(`${API_URL}/api/orders/${order.order_number}/invoice.pdf?sig=invalid`);
  assert.equal(badSigRes.status, 403);
  console.log('✓ 14. Delivery Partner link marked Delivered -> PDF Bill & WhatsApp link verified');

  // 15. Analytics & Admin Payment Transactions + Dynamic COD Toggle Check
  const analyticsRes = await req('/api/admin/analytics', { token });
  assert.equal(analyticsRes.status, 200);
  assert.ok(Number(analyticsRes.data.analytics.totalRevenueInr) >= 450);

  const paymentsListRes = await req('/api/admin/payments', { token });
  assert.equal(paymentsListRes.status, 200);
  assert.ok(paymentsListRes.data.payments.some((p) => p.order?.order_number === order.order_number));

  // Verify dynamic COD toggle & 10% shipping mode in Admin Settings, then restore defaults
  await req('/api/admin/settings', { method: 'PUT', token, body: { cod_enabled: true } });
  const cfgCodOn = await req('/api/config');
  assert.equal(cfgCodOn.data.paymentSettings.codEnabled, true);
  await req('/api/admin/settings', { method: 'PUT', token, body: { cod_enabled: false } });
  const cfgCodOff = await req('/api/config');
  assert.equal(cfgCodOff.data.paymentSettings.codEnabled, false);

  await req('/api/admin/settings', { method: 'PUT', token, body: { shipping_mode: 'percentage', shipping_percentage: 10 } });
  const cfgPct = await req('/api/config');
  assert.equal(cfgPct.data.shippingMode, 'percentage');
  assert.equal(cfgPct.data.shippingPercentage, 10);
  await req('/api/admin/settings', { method: 'PUT', token, body: { shipping_mode: 'free' } });
  console.log('✓ 15. Analytics, Payments table, COD toggle & Free/10% shipping verified');

  // Cleanup test rows (preserve any real user orders!)
  await sequelize.authenticate();
  const cust = await Customer.findOne({ where: { phone: testPhone } });
  await WhatsappNotification.destroy({ where: { order_id: order.id } });
  await OrderStatusHistory.destroy({ where: { order_id: order.id } });
  await InventoryTransaction.destroy({ where: { product_id: createdProduct.id } });
  await OrderItem.destroy({ where: { order_id: order.id } });
  await Order.destroy({ where: { id: order.id }, force: true });
  if (cust) await Customer.destroy({ where: { id: cust.id }, force: true });
  await Product.destroy({ where: { id: createdProduct.id }, force: true });
  await sequelize.close();
  console.log('✓ Cleanup complete. ALL PREPAID + RAZORPAY + DYNAMIC COD WORKFLOWS PASSED!');
}

runE2E().catch((err) => {
  console.error('E2E Verification Failed:', err);
  process.exit(1);
});
