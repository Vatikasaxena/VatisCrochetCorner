import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  slugify,
  parseVariantPriceOverride,
  resolveUnitPrice,
  buildProductSeoMetadata,
} from '../src/middleware/validate.js';
import { signToken } from '../src/middleware/auth.js';
import { verifyRazorpaySignature } from '../src/services/razorpay.service.js';
import { generateOrderInvoicePdfBuffer } from '../src/services/pdf.service.js';

test('slugify formats product titles cleanly for SEO URLs', () => {
  assert.equal(slugify("Vati's Lavender Blossom Keychain!"), 'vatis-lavender-blossom-keychain');
  assert.equal(slugify('Rubber Bands / Hair Ties'), 'rubber-bands-hair-ties');
});

test('signToken creates a valid JWT string', () => {
  const token = signToken({ id: 1, type: 'admin', role: 'super_admin' });
  assert.equal(typeof token, 'string');
  assert.equal(token.split('.').length, 3);
});

test('verifyRazorpaySignature validates HMAC-SHA256 signatures accurately', () => {
  const secret = 'rzp_test_secret_123456';
  const orderId = 'order_Test123';
  const paymentId = 'pay_Test456';
  const validSig = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  assert.equal(
    verifyRazorpaySignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: validSig,
      keySecret: secret,
    }),
    true
  );

  assert.equal(
    verifyRazorpaySignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: 'tampered_signature',
      keySecret: secret,
    }),
    false
  );
});

test('parseVariantPriceOverride and resolveUnitPrice handle overrides safely', () => {
  assert.equal(parseVariantPriceOverride(null), null);
  assert.equal(parseVariantPriceOverride(''), null);
  assert.equal(parseVariantPriceOverride(0), null);
  assert.equal(parseVariantPriceOverride(-50), null);
  assert.equal(parseVariantPriceOverride('abc'), null);
  assert.equal(parseVariantPriceOverride('249.5'), 249.5);
  assert.equal(parseVariantPriceOverride(299.999), 300);

  const product = { price_inr: 199 };
  assert.equal(resolveUnitPrice(product, null), 199);
  assert.equal(resolveUnitPrice(product, { price_override_inr: null }), 199);
  assert.equal(resolveUnitPrice(product, { price_override_inr: '' }), 199);
  assert.equal(resolveUnitPrice(product, { price_override_inr: 249 }), 249);
});

test('generateOrderInvoicePdfBuffer handles long addresses, wrapped names, and multi-page orders', async () => {
  const items = Array.from({ length: 30 }, (_, idx) => ({
    product_sku: `VCC-LONG-SKU-${idx + 1}`,
    product_name: `Handmade Pastel Lavender Blossom Crochet Keychain Gift Set Edition ${idx + 1}`,
    selected_color: 'Dusty Lavender & Cream',
    quantity: 1,
    unit_price_inr: 199,
    line_total_inr: 199,
  }));

  const order = {
    order_number: 'VCC-000999',
    created_at: new Date(),
    customer_name: 'Test Customer With Long Name',
    customer_phone: '9876543210',
    customer_email: null,
    shipping_address:
      'Flat No. 402, Lavender Residency Tower B, Opposite Central Community Park, Near Metro Gate 3, Sector 62',
    landmark: 'Next to State Bank Branch',
    city: 'Noida',
    state: 'Uttar Pradesh',
    pincode: '201301',
    order_status: 'Delivered',
    payment_method: 'cod',
    payment_status: 'Paid',
    upi_utr: '434011223344556677889900',
    subtotal_inr: 5970,
    delivery_charge_inr: 0,
    discount_inr: 200,
    coupon_code: 'LOVE200',
    tax_inr: 0,
    total_inr: 5770,
    shipping: {
      courier_name: 'Delhivery Express Surface',
      tracking_number: 'DLV1234567890123456',
    },
    items,
  };

  const pdfBuf = await generateOrderInvoicePdfBuffer(order, {
    business_name: "Vati's Crochet Corner",
    upi_id: 'secret-test-id@ybl',
  });
  assert.ok(Buffer.isBuffer(pdfBuf));
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  const pageMatches = pdfBuf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || [];
  assert.ok(pageMatches.length >= 2, `Expected multi-page PDF, got ${pageMatches.length} page(s)`);
});

test('buildProductSeoMetadata auto-generates deduped keywords and preserves admin overrides', () => {
  const auto = buildProductSeoMetadata({
    name: 'Lavender Crochet Laddu Gopal Dress',
    categoryName: 'Laddu Gopal Dress',
    description: 'Soft handmade crochet poshak for Kanha ji in pastel lavender yarn.',
    primaryColor: 'Lavender',
    variants: [{ color_name: 'Pastel Lavender', size_label: 'Size 2' }, { color_name: 'lavender' }],
    material: 'Soft Cotton Yarn',
  });
  assert.equal(auto.meta_title, "Lavender Crochet Laddu Gopal Dress | Vati's Craft Lab");
  assert.ok(auto.meta_keywords.includes('Laddu Gopal Dress'));
  assert.ok(auto.meta_keywords.includes('Size 2'));
  assert.ok(auto.meta_keywords.includes("Vati's Craft Lab"));

  const custom = buildProductSeoMetadata({
    name: 'Cute Flower Keychain',
    categoryName: 'Crochet Keychains',
    metaTitle: 'Custom Keychain Title',
    metaDescription: 'Custom share text',
    metaKeywords: 'bag charm, birthday gift, Cute Flower Keychain',
  });
  assert.equal(custom.meta_title, 'Custom Keychain Title');
  assert.equal(custom.meta_description, 'Custom share text');
  assert.ok(custom.meta_keywords.startsWith('bag charm, birthday gift, Cute Flower Keychain'));
});
