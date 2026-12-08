import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function resolveRazorpayCredentials(settings) {
  const keyId = String(settings?.razorpay_key_id || env.razorpay.keyId || '').trim();
  const keySecret = String(settings?.razorpay_key_secret || env.razorpay.keySecret || '').trim();
  return {
    configured: Boolean(keyId && keySecret),
    keyId,
    keySecret,
  };
}

export async function createRazorpayOrder({ keyId, keySecret, amountInr, receipt, notes = {} }) {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const amountPaise = Math.round(Number(amountInr) * 100);

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: String(receipt),
      notes,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.description || `Razorpay order creation failed (${res.status})`);
  }
  return data;
}

export function verifyRazorpaySignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !keySecret) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(String(razorpaySignature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function refundRazorpayPayment({ keyId, keySecret, paymentId, amountInr }) {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const amountPaise = Math.round(Number(amountInr) * 100);

  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: amountPaise }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.description || `Razorpay refund failed (${res.status})`);
  }
  return data;
}
