import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import Razorpay from 'razorpay';
import { createClient } from '@supabase/supabase-js';

const {
  PORT = 4000,
  FRONTEND_ORIGIN = 'http://localhost:5173,https://voidwings.me,https://www.voidwings.me',
  RAZORPAY_KEY_ID = '',
  RAZORPAY_KEY_SECRET = '',
  RAZORPAY_WEBHOOK_SECRET = '',
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || SUPABASE_SERVICE_ROLE_KEY.includes('your_supabase')) {
  console.error('Missing real SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in backend/.env');
  process.exit(1);
}

const isDemoRazorpay =
  !RAZORPAY_KEY_ID ||
  !RAZORPAY_KEY_SECRET ||
  RAZORPAY_KEY_ID.includes('your_key_id') ||
  RAZORPAY_KEY_SECRET.includes('your_razorpay');

const razorpay = isDemoRazorpay
  ? null
  : new Razorpay({
      key_id: RAZORPAY_KEY_ID,
      key_secret: RAZORPAY_KEY_SECRET,
    });

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const app = express();

app.use(
  cors({
    origin: FRONTEND_ORIGIN.split(',').map((s) => s.trim()),
  })
);

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyCheckoutSignature({ razorpay_order_id, razorpay_payment_id, razorpay_signature }) {
  const expected = crypto
    .createHmac('sha256', RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');
  return timingSafeHexEqual(expected, razorpay_signature);
}

// Raw-body webhook route MUST come before express.json()
app.post('/api/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    if (!RAZORPAY_WEBHOOK_SECRET || !signature) {
      return res.status(400).json({ error: 'Missing webhook signature configuration' });
    }

    const expected = crypto
      .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
      .update(req.body)
      .digest('hex');

    if (!timingSafeHexEqual(expected, String(signature))) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    const event = JSON.parse(req.body.toString('utf8'));
    const paymentEntity = event?.payload?.payment?.entity;
    const rpOrderId = paymentEntity?.order_id;
    const rpPaymentId = paymentEntity?.id;

    if (event.event === 'payment.captured' && rpOrderId) {
      await supabaseAdmin
        .from('orders')
        .update({
          status: 'PAID',
          razorpay_payment_id: rpPaymentId ?? null,
        })
        .eq('razorpay_order_id', rpOrderId);
    } else if (event.event === 'payment.failed' && rpOrderId) {
      await supabaseAdmin
        .from('orders')
        .update({
          status: 'FAILED',
          razorpay_payment_id: rpPaymentId ?? null,
        })
        .eq('razorpay_order_id', rpOrderId)
        .neq('status', 'PAID');
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
});

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'classy-fashion-payment-api',
    mode: isDemoRazorpay ? 'demo-upi' : 'razorpay',
  });
});

// 1. Create Razorpay Order + PENDING order record in Supabase
app.post('/api/create-order', async (req, res) => {
  try {
    const { customerName, customerPhone, shippingAddress, items } = req.body ?? {};

    if (!customerName?.trim() || !customerPhone?.trim() || !shippingAddress?.trim()) {
      return res.status(400).json({ error: 'Customer name, phone, and shipping address are required' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart cannot be empty' });
    }

    const productIds = [...new Set(items.map((i) => i.productId).filter(Boolean))];
    const { data: dbProducts, error: prodError } = await supabaseAdmin
      .from('products')
      .select('id, name, base_price, discount_percentage, in_stock, product_variants(size_label, stock_qty, price_override)')
      .in('id', productIds);

    if (prodError || !dbProducts) {
      return res.status(500).json({ error: 'Failed to validate catalog items' });
    }

    const productMap = new Map(dbProducts.map((p) => [p.id, p]));
    let totalRupees = 0;
    const normalizedItems = [];

    for (const item of items) {
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const prod = productMap.get(item.productId);
      if (!prod || !prod.in_stock) {
        return res.status(400).json({ error: 'One or more items in your bag are unavailable' });
      }

      const variant = (prod.product_variants ?? []).find((v) => v.size_label === item.size);
      if (variant && variant.stock_qty < qty) {
        return res.status(400).json({
          error: `Insufficient stock for ${prod.name} (Size ${item.size})`,
        });
      }

      const unitBase =
        variant?.price_override != null ? Number(variant.price_override) : Number(prod.base_price);
      const discount = Number(prod.discount_percentage) || 0;
      const unitFinal = Math.max(1, Math.round(unitBase * (1 - discount / 100)));

      totalRupees += unitFinal * qty;
      normalizedItems.push({
        productId: prod.id,
        name: prod.name,
        size: item.size || 'M',
        quantity: qty,
        unitPrice: unitFinal,
      });
    }

    const amountPaise = totalRupees * 100;
    const receipt = `cf_${Date.now()}`;

    let rpOrderId = `order_demo_${Date.now()}`;
    if (!isDemoRazorpay && razorpay) {
      const rpOrder = await razorpay.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
        },
      });
      rpOrderId = rpOrder.id;
    }

    const { data: savedOrder, error: insertError } = await supabaseAdmin
      .from('orders')
      .insert({
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        shipping_address: shippingAddress.trim(),
        items: normalizedItems,
        total_amount: totalRupees,
        razorpay_order_id: rpOrderId,
        status: 'PENDING',
      })
      .select('id, razorpay_order_id, total_amount, status')
      .single();

    if (insertError) {
      console.error('Supabase order insert error:', insertError);
      return res.status(500).json({ error: 'Failed to create order record' });
    }

    return res.status(201).json({
      demoMode: isDemoRazorpay,
      orderId: savedOrder.id,
      razorpayOrderId: rpOrderId,
      amountPaise,
      currency: 'INR',
      totalAmount: totalRupees,
      keyId: isDemoRazorpay ? 'rzp_demo_mode' : RAZORPAY_KEY_ID,
    });
  } catch (err) {
    console.error('Create order error:', err);
    return res.status(500).json({ error: 'Unable to initiate payment order' });
  }
});

// 2. Verify Razorpay Signature (or Demo UPI Payment) & Mark Order PAID
app.post('/api/verify-payment', async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};

    if (!razorpay_order_id) {
      return res.status(400).json({ error: 'Missing razorpay_order_id' });
    }

    let finalPaymentId = razorpay_payment_id;

    if (isDemoRazorpay && String(razorpay_order_id).startsWith('order_demo_')) {
      finalPaymentId = finalPaymentId || `pay_demo_${Date.now()}`;
    } else {
      if (!razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ error: 'Missing payment verification fields' });
      }
      const isValid = verifyCheckoutSignature({
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      });
      if (!isValid) {
        return res.status(400).json({ error: 'Payment signature verification failed' });
      }
    }

    const { data: updatedOrder, error } = await supabaseAdmin
      .from('orders')
      .update({
        razorpay_payment_id: finalPaymentId,
        status: 'PAID',
      })
      .eq('razorpay_order_id', razorpay_order_id)
      .select('id, razorpay_order_id, razorpay_payment_id, total_amount, status')
      .single();

    if (error || !updatedOrder) {
      return res.status(404).json({ error: 'Order not found for verification' });
    }

    return res.json({
      verified: true,
      order: updatedOrder,
    });
  } catch (err) {
    console.error('Verify payment error:', err);
    return res.status(500).json({ error: 'Payment verification error' });
  }
});

app.listen(PORT, () => {
  console.log(
    `Payment API running on http://localhost:${PORT} [${isDemoRazorpay ? 'DEMO UPI MODE' : 'RAZORPAY LIVE/TEST MODE'}]`
  );
});