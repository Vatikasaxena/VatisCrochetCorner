import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { slugify } from '../src/middleware/validate.js';
import { signToken } from '../src/middleware/auth.js';
import { verifyRazorpaySignature } from '../src/services/razorpay.service.js';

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
