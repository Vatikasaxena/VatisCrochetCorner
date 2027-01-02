import { Router } from 'express';
import { Op, Transaction } from 'sequelize';
import { body } from 'express-validator';
import {
  sequelize,
  Customer,
  Category,
  Product,
  ProductImage,
  ProductVariant,
  CartItem,
  Order,
  OrderItem,
  OrderStatusHistory,
  Payment,
  InventoryTransaction,
  Coupon,
  CouponUsage,
  ShippingDetail,
  BusinessSetting,
  CustomerMessage,
  Testimonial,
} from '../models/index.js';
import { env } from '../config/env.js';
import { handleValidation, resolveUnitPrice } from '../middleware/validate.js';
import {
  dispatchBusinessOrderNotification,
  dispatchOrderStatusUpdateToCustomer,
  buildUpiPaymentUri,
} from '../services/whatsapp.service.js';
import {
  verifyInvoiceToken,
  verifyDeliveryToken,
  streamOrderInvoicePdf,
} from '../services/pdf.service.js';
import { sendOrderStatusEmail } from '../services/email.service.js';
import {
  resolveRazorpayCredentials,
  createRazorpayOrder,
  verifyRazorpaySignature,
} from '../services/razorpay.service.js';

const router = Router();

const productIncludes = [
  { model: Category, as: 'category', attributes: ['id', 'name', 'slug'] },
  {
    model: ProductImage,
    as: 'images',
    attributes: ['id', 'variant_id', 'image_url', 'alt_text', 'display_style', 'is_primary', 'sort_order'],
  },
  {
    model: ProductVariant,
    as: 'variants',
    attributes: ['id', 'color_name', 'color_hex', 'size_label', 'price_override_inr', 'image_url', 'stock_quantity', 'is_available'],
  },
];

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits;
}

async function getSettings(transaction) {
  let settings = await BusinessSetting.findOne({ transaction });
  if (!settings) {
    settings = await BusinessSetting.create({}, { transaction });
  }
  return settings;
}

function computeShipping(subtotalAfterDiscount, settings) {
  if (subtotalAfterDiscount <= 0) return 0;
  const mode = settings?.shipping_mode || 'free';
  if (mode === 'free') return 0;

  const threshold = Number(settings?.free_shipping_threshold_inr ?? 0);
  if (threshold > 0 && subtotalAfterDiscount >= threshold) return 0;

  if (mode === 'percentage') {
    const pct = Math.max(0, Number(settings?.shipping_percentage ?? 10));
    return Number(((subtotalAfterDiscount * pct) / 100).toFixed(2));
  }

  return Number(settings?.default_shipping_inr ?? 0);
}

async function evaluateCoupon(code, subtotal, transaction) {
  if (!code || !String(code).trim()) return { coupon: null, discount: 0 };
  const cleanCode = String(code).trim().toUpperCase();
  const coupon = await Coupon.findOne({
    where: { code: cleanCode, is_active: true },
    transaction,
  });
  if (!coupon) {
    throw Object.assign(new Error('Invalid or inactive coupon code.'), { status: 400 });
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
    throw Object.assign(new Error('This coupon has expired.'), { status: 400 });
  }
  if (coupon.usage_limit && Number(coupon.used_count) >= Number(coupon.usage_limit)) {
    throw Object.assign(new Error('This coupon has reached its usage limit.'), { status: 400 });
  }
  if (subtotal < Number(coupon.min_order_inr || 0)) {
    throw Object.assign(
      new Error(`Minimum order of ₹${Number(coupon.min_order_inr)} required for ${cleanCode}.`),
      { status: 400 }
    );
  }

  let discount =
    coupon.discount_type === 'percentage'
      ? (subtotal * Number(coupon.discount_value)) / 100
      : Number(coupon.discount_value);

  if (coupon.max_discount_inr && discount > Number(coupon.max_discount_inr)) {
    discount = Number(coupon.max_discount_inr);
  }
  discount = Math.min(subtotal, Number(discount.toFixed(2)));
  return { coupon, discount };
}

router.get('/health', async (_req, res) => {
  try {
    await sequelize.authenticate();
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'degraded', database: 'disconnected', message: err.message });
  }
});

// Live Storefront Configuration & Policies from Business Settings
router.get('/config', async (_req, res, next) => {
  try {
    const s = await getSettings();
    const rzp = resolveRazorpayCredentials(s);
    res.json({
      brandName: s.business_name,
      tagline: s.tagline,
      logoUrl: s.logo_url,
      bannerUrl: s.banner_url,
      whatsappNumber: s.whatsapp_number,
      upiPayeeName: s.upi_payee_name || env.store.upiPayeeName,
      shippingMode: s.shipping_mode || 'free',
      shippingPercentage: Number(s.shipping_percentage ?? 10),
      defaultDeliveryChargeInr: Number(s.default_shipping_inr ?? 0),
      freeDeliveryThresholdInr: Number(s.free_shipping_threshold_inr ?? 799),
      currencyCode: s.currency_code,
      currencySymbol: s.currency_symbol,
      taxRatePercent: Number(s.tax_rate_percent),
      announcementText: s.announcement_text,
      enableOnlinePayment: Boolean(s.online_payment_enabled),
      paymentSettings: {
        onlinePaymentEnabled: Boolean(s.online_payment_enabled),
        codEnabled: Boolean(s.cod_enabled),
        upiQrEnabled: Boolean(s.upi_qr_enabled),
        paymentGateway: s.payment_gateway || 'razorpay',
        razorpayConfigured: rzp.configured,
        razorpayKeyId: s.online_payment_enabled && rzp.configured ? rzp.keyId : null,
      },
      policies: {
        returnPolicy: s.return_policy,
        refundPolicy: s.refund_policy,
        privacyPolicy: s.privacy_policy,
        termsConditions: s.terms_conditions,
      },
      social: {
        phone: s.phone,
        email: s.email,
        youtube: s.youtube_url || 'https://youtube.com/@glamour_grind27?si=XInKNRpY9C2XR4uW',
        facebook: s.facebook_url || 'https://www.facebook.com/share/19u4G4rmYz/',
        instagram:
          s.instagram_url || 'https://www.instagram.com/glamour_grind2707?gwpx=MWExZjRwYW52aHprMw==',
      },
    });
  } catch (err) {
    next(err);
  }
});

// Active Categories
router.get('/categories', async (_req, res, next) => {
  try {
    const categories = await Category.findAll({
      where: { is_active: true },
      order: [['display_order', 'ASC'], ['id', 'ASC']],
    });
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

// Public Products Listing: ONLY published & available products from MySQL
router.get('/products', async (req, res, next) => {
  try {
    const { category, search, sort = 'newest', inStock, featured, bestSeller, newArrival } = req.query;

    const where = {
      status: 'published',
      is_available: true,
    };

    if (inStock === 'true' || req.query.available === 'true') {
      where.stock_quantity = { [Op.gt]: 0 };
    }
    if (featured === 'true') where.is_featured = true;
    if (bestSeller === 'true') where.is_best_seller = true;
    if (newArrival === 'true') where.is_new_arrival = true;

    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      where[Op.or] = [
        { name: { [Op.like]: q } },
        { sku: { [Op.like]: q } },
        { short_description: { [Op.like]: q } },
        { description: { [Op.like]: q } },
      ];
    }

    if (category && category !== 'all') {
      const cat = await Category.findOne({ where: { slug: String(category), is_active: true } });
      if (!cat) return res.json({ products: [] });
      where.category_id = cat.id;
    }

    let order = [['created_at', 'DESC']];
    if (sort === 'price_asc') order = [['price_inr', 'ASC']];
    else if (sort === 'price_desc') order = [['price_inr', 'DESC']];
    else if (sort === 'bestseller') order = [['is_best_seller', 'DESC'], ['created_at', 'DESC']];
    else if (sort === 'featured') order = [['is_featured', 'DESC'], ['created_at', 'DESC']];

    const products = await Product.findAll({
      where,
      include: productIncludes,
      order: [
        ...order,
        [{ model: ProductImage, as: 'images' }, 'is_primary', 'DESC'],
        [{ model: ProductImage, as: 'images' }, 'sort_order', 'ASC'],
      ],
    });

    return res.json({ products });
  } catch (err) {
    return next(err);
  }
});

// Public Single Product: ONLY published & available
router.get('/products/:slug', async (req, res, next) => {
  try {
    const product = await Product.findOne({
      where: { slug: req.params.slug, status: 'published', is_available: true },
      include: productIncludes,
      order: [
        [{ model: ProductImage, as: 'images' }, 'is_primary', 'DESC'],
        [{ model: ProductImage, as: 'images' }, 'sort_order', 'ASC'],
      ],
    });
    if (!product) {
      return res.status(404).json({ message: 'Product not found or currently unavailable.' });
    }
    const related = await Product.findAll({
      where: {
        category_id: product.category_id,
        id: { [Op.ne]: product.id },
        status: 'published',
        is_available: true,
      },
      include: productIncludes,
      limit: 4,
    });
    return res.json({ product, related });
  } catch (err) {
    return next(err);
  }
});

// Testimonials
router.get('/testimonials', async (_req, res, next) => {
  try {
    const testimonials = await Testimonial.findAll({
      where: { is_approved: true },
      order: [['created_at', 'DESC']],
    });
    res.json({ testimonials });
  } catch (err) {
    next(err);
  }
});

// Gallery showcase strictly from published products
router.get('/gallery', async (_req, res, next) => {
  try {
    const images = await ProductImage.findAll({
      include: [
        {
          model: Product,
          as: 'product',
          required: true,
          where: { status: 'published', is_available: true },
          attributes: ['id', 'name', 'slug', 'price_inr'],
          include: [{ model: Category, as: 'category', attributes: ['name', 'slug'] }],
        },
      ],
      order: [['is_primary', 'DESC'], ['created_at', 'DESC']],
      limit: 12,
    });
    res.json({ images });
  } catch (err) {
    next(err);
  }
});

// Customer Enquiry / Contact Form
router.post(
  '/messages',
  [
    body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Please enter your name.'),
    body('email').isEmail().normalizeEmail().withMessage('Please enter a valid email address.'),
    body('phone').optional({ nullable: true, checkFalsy: true }).trim().isLength({ min: 7, max: 20 }),
    body('subject').trim().isLength({ min: 2, max: 180 }).withMessage('Subject is required.'),
    body('message').trim().isLength({ min: 5, max: 3000 }).withMessage('Please write your message.'),
    body('inquiry_type').optional().isIn(['general', 'custom_order', 'bulk_gift', 'order_support']),
    handleValidation,
  ],
  async (req, res, next) => {
    try {
      const record = await CustomerMessage.create({
        name: req.body.name,
        email: req.body.email,
        phone: req.body.phone || null,
        subject: req.body.subject,
        message: req.body.message,
        inquiry_type: req.body.inquiry_type || 'general',
      });
      res.status(201).json({
        message: "Thank you for reaching out! We'll get back to you shortly.",
        enquiry: record,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Guest Session Cart Endpoints (Backed by MySQL `cart_items`, no customer login)
function getSessionId(req) {
  const sid = req.headers['x-session-id'];
  return sid && String(sid).trim() ? String(sid).trim().slice(0, 120) : null;
}

router.get('/cart', async (req, res, next) => {
  try {
    const session_id = getSessionId(req);
    if (!session_id) return res.json({ items: [] });

    const items = await CartItem.findAll({
      where: { session_id },
      include: [
        {
          model: Product,
          as: 'product',
          required: true,
          where: { status: 'published', is_available: true },
          include: [
            { model: ProductImage, as: 'images' },
            { model: ProductVariant, as: 'variants' },
          ],
        },
        { model: ProductVariant, as: 'variant' },
      ],
      order: [['created_at', 'ASC']],
    });
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/cart',
  [
    body('product_id').isInt({ min: 1 }),
    body('quantity').optional().isInt({ min: 1, max: 50 }),
    body('selected_color').optional({ nullable: true }).trim().isLength({ max: 80 }),
    body('custom_note').optional({ nullable: true }).trim().isLength({ max: 400 }),
    handleValidation,
  ],
  async (req, res, next) => {
    try {
      const session_id = getSessionId(req);
      if (!session_id) {
        return res.status(400).json({ message: 'x-session-id header is required.' });
      }
      const { product_id, variant_id = null, selected_color = null, quantity = 1, custom_note = null } = req.body;
      const product = await Product.findOne({
        where: { id: product_id, status: 'published', is_available: true },
      });
      if (!product) {
        return res.status(404).json({ message: 'Product is currently unavailable.' });
      }

      let matchedVariant = null;
      if (variant_id !== null && variant_id !== undefined && String(variant_id).trim() !== '') {
        matchedVariant = await ProductVariant.findOne({
          where: { id: Number(variant_id), product_id: product.id },
        });
        if (!matchedVariant || !matchedVariant.is_available) {
          return res.status(400).json({ message: 'Selected variant is currently unavailable.' });
        }
      }

      const resolvedVariantId = matchedVariant ? matchedVariant.id : null;
      const resolvedColor = selected_color || (matchedVariant ? matchedVariant.color_name : null);

      const existing = await CartItem.findOne({
        where: { session_id, product_id, variant_id: resolvedVariantId, selected_color: resolvedColor, custom_note },
      });
      const desiredQty = (existing ? existing.quantity : 0) + Number(quantity);
      const maxStock = matchedVariant
        ? Math.min(Number(product.stock_quantity), Number(matchedVariant.stock_quantity))
        : Number(product.stock_quantity);
      if (desiredQty > maxStock) {
        return res.status(400).json({
          message: `Only ${maxStock} units of "${product.name}${resolvedColor ? ` (${resolvedColor})` : ''}" available in stock.`,
        });
      }

      if (existing) {
        await existing.update({ quantity: desiredQty });
        return res.json({ item: existing });
      }

      const item = await CartItem.create({
        session_id,
        product_id,
        variant_id: resolvedVariantId,
        selected_color: resolvedColor,
        quantity: Number(quantity),
        custom_note,
      });
      return res.status(201).json({ item });
    } catch (err) {
      return next(err);
    }
  }
);

router.put('/cart/:id', async (req, res, next) => {
  try {
    const session_id = getSessionId(req);
    if (!session_id) return res.status(400).json({ message: 'Cart session missing.' });

    const item = await CartItem.findOne({
      where: { id: req.params.id, session_id },
      include: [{ model: Product, as: 'product' }],
    });
    if (!item) return res.status(404).json({ message: 'Cart item not found.' });

    const qty = Math.max(1, Math.min(50, Number(req.body.quantity || 1)));
    if (item.product && qty > Number(item.product.stock_quantity)) {
      return res.status(400).json({
        message: `Only ${item.product.stock_quantity} units available in stock.`,
      });
    }
    await item.update({ quantity: qty });
    return res.json({ item });
  } catch (err) {
    return next(err);
  }
});

router.delete('/cart/:id', async (req, res, next) => {
  try {
    const session_id = getSessionId(req);
    if (!session_id) return res.status(400).json({ message: 'Cart session missing.' });
    await CartItem.destroy({ where: { id: req.params.id, session_id } });
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// Validate Coupon at Checkout
router.post(
  '/coupons/validate',
  [
    body('code').trim().notEmpty().withMessage('Coupon code is required.'),
    body('subtotal').isFloat({ min: 0 }).withMessage('Valid subtotal required.'),
    handleValidation,
  ],
  async (req, res, next) => {
    try {
      const { coupon, discount } = await evaluateCoupon(req.body.code, Number(req.body.subtotal));
      res.json({
        valid: true,
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: Number(coupon.discount_value),
        discount_inr: discount,
        description: coupon.description,
      });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ message: err.message });
      return next(err);
    }
  }
);

// Guest Checkout & Order Creation (Full Transactional Price/Stock Verification)
router.post(
  '/orders',
  [
    body('customer_name').trim().isLength({ min: 2, max: 120 }).withMessage('Full name is required.'),
    body('customer_email').optional({ nullable: true, checkFalsy: true }).isEmail().normalizeEmail(),
    body('customer_phone').trim().isLength({ min: 8, max: 20 }).withMessage('Valid mobile/WhatsApp number is required.'),
    body('shipping_address').trim().isLength({ min: 5, max: 500 }).withMessage('Delivery address is required.'),
    body('city').trim().isLength({ min: 2, max: 100 }).withMessage('City is required.'),
    body('state').trim().isLength({ min: 2, max: 100 }).withMessage('State is required.'),
    body('pincode').trim().isLength({ min: 4, max: 12 }).withMessage('Pincode is required.'),
    body('landmark').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 200 }),
    body('order_channel').optional().isIn(['website', 'whatsapp']),
    body('payment_method')
      .optional()
      .isIn(['razorpay', 'upi', 'cod', 'manual_upi', 'online_optional'])
      .withMessage('Invalid payment method selected.'),
    body('upi_utr').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 120 }),
    body('items').isArray({ min: 1 }).withMessage('Order must contain at least one item.'),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction({
      isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED,
    });

    try {
      const {
        customer_name,
        customer_email = null,
        customer_phone,
        shipping_address,
        city,
        state,
        pincode,
        landmark = null,
        coupon_code = null,
        order_channel = 'website',
        payment_method = 'upi',
        upi_utr = null,
        customer_notes = null,
        items,
      } = req.body;

      // Lock business_settings row to guarantee atomic sequential order number VCC-000001
      const settings = await BusinessSetting.findOne({
        transaction: tx,
        lock: tx.LOCK.UPDATE,
      });
      const activeSettings = settings || (await BusinessSetting.create({}, { transaction: tx }));

      let seqNumber = Number(activeSettings.next_order_sequence || 1);
      let orderNumber = `VCC-${String(seqNumber).padStart(6, '0')}`;
      while (await Order.findOne({ where: { order_number: orderNumber }, paranoid: false, transaction: tx })) {
        seqNumber += 1;
        orderNumber = `VCC-${String(seqNumber).padStart(6, '0')}`;
      }
      await activeSettings.update({ next_order_sequence: seqNumber + 1 }, { transaction: tx });

      // Validate products, live prices, and deduct stock atomically
      let subtotal = 0;
      const preparedItems = [];
      const stockDeductions = [];

      for (const reqItem of items) {
        const product = await Product.findOne({
          where: { id: reqItem.product_id },
          include: [
            { model: ProductImage, as: 'images' },
            { model: ProductVariant, as: 'variants' },
          ],
          transaction: tx,
          lock: tx.LOCK.UPDATE,
        });

        if (!product || product.status !== 'published' || !product.is_available) {
          await tx.rollback();
          return res.status(400).json({
            message: `"${reqItem.product_name || 'Selected product'}" is currently unavailable.`,
          });
        }

        const qty = Math.max(1, Math.min(50, Number(reqItem.quantity || 1)));
        const currentStock = Number(product.stock_quantity);
        if (currentStock < qty) {
          await tx.rollback();
          return res.status(400).json({
            message:
              currentStock === 0
                ? `"${product.name}" is currently out of stock.`
                : `Only ${currentStock} unit(s) of "${product.name}" available in stock.`,
          });
        }

        let matchedVariant = null;
        if (reqItem.variant_id) {
          matchedVariant = product.variants?.find((v) => Number(v.id) === Number(reqItem.variant_id)) || null;
          if (!matchedVariant || !matchedVariant.is_available) {
            await tx.rollback();
            return res.status(400).json({
              message: `Selected variant of "${product.name}" is currently unavailable.`,
            });
          }
        } else if (reqItem.selected_color && Array.isArray(product.variants)) {
          const lowerColor = String(reqItem.selected_color).trim().toLowerCase();
          const colorMatches = product.variants.filter(
            (v) => v.is_available && String(v.color_name || '').trim().toLowerCase() === lowerColor
          );
          if (colorMatches.length === 1) {
            matchedVariant = colorMatches[0];
          }
        }

        if (matchedVariant && Number(matchedVariant.stock_quantity) < qty) {
          await tx.rollback();
          return res.status(400).json({
            message:
              Number(matchedVariant.stock_quantity) === 0
                ? `"${product.name} (${matchedVariant.color_name})" is currently out of stock.`
                : `Only ${matchedVariant.stock_quantity} unit(s) of "${product.name} (${matchedVariant.color_name})" available in stock.`,
          });
        }

        const unitPrice = resolveUnitPrice(product, matchedVariant);
        const lineTotal = Number((unitPrice * qty).toFixed(2));
        subtotal += lineTotal;

        const variantImg = matchedVariant
          ? product.images?.find((img) => Number(img.variant_id) === Number(matchedVariant.id))?.image_url ||
            matchedVariant.image_url ||
            null
          : null;
        const primaryImg =
          variantImg ||
          product.images?.find((img) => img.is_primary)?.image_url ||
          product.images?.[0]?.image_url ||
          null;

        preparedItems.push({
          product_id: product.id,
          product_name: product.name,
          product_sku: product.sku,
          product_image_url: primaryImg,
          selected_color: matchedVariant?.color_name || reqItem.selected_color || product.primary_color || null,
          quantity: qty,
          mrp_at_purchase_inr: product.mrp_inr ? Number(product.mrp_inr) : null,
          unit_price_inr: unitPrice,
          line_total_inr: lineTotal,
          custom_note: reqItem.custom_note ? String(reqItem.custom_note).slice(0, 400) : null,
        });

        const newStock = currentStock - qty;
        await product.update({ stock_quantity: newStock }, { transaction: tx });
        stockDeductions.push({
          product_id: product.id,
          change_amount: -qty,
          previous_stock: currentStock,
          new_stock: newStock,
        });
      }

      const subtotalRounded = Number(subtotal.toFixed(2));
      const { coupon, discount } = await evaluateCoupon(coupon_code, subtotalRounded, tx);
      const afterDiscount = Math.max(0, Number((subtotalRounded - discount).toFixed(2)));
      const deliveryCharge = computeShipping(afterDiscount, activeSettings);
      const taxRate = Number(activeSettings.tax_rate_percent || 0);
      const taxInr = Number(((afterDiscount * taxRate) / 100).toFixed(2));
      const totalAmount = Number((afterDiscount + deliveryCharge + taxInr).toFixed(2));

      // Upsert Customer record by normalized phone (prevent duplicate customers)
      const normalizedPhone = normalizePhone(customer_phone);
      let customer = await Customer.findOne({
        where: { phone: normalizedPhone },
        transaction: tx,
        lock: tx.LOCK.UPDATE,
      });

      if (customer) {
        await customer.update(
          {
            full_name: customer_name,
            email: customer_email || customer.email,
            address: shipping_address,
            city,
            state,
            pincode,
            landmark: landmark || customer.landmark,
            total_orders: Number(customer.total_orders) + 1,
            total_spent_inr: Number((Number(customer.total_spent_inr) + totalAmount).toFixed(2)),
            last_order_at: new Date(),
          },
          { transaction: tx }
        );
      } else {
        customer = await Customer.create(
          {
            full_name: customer_name,
            phone: normalizedPhone,
            email: customer_email,
            address: shipping_address,
            city,
            state,
            pincode,
            landmark,
            total_orders: 1,
            total_spent_inr: totalAmount,
            last_order_at: new Date(),
          },
          { transaction: tx }
        );
      }

      // Validate payment method against live MySQL business_settings
      const chosenMethod = payment_method || (activeSettings.online_payment_enabled ? 'upi' : 'cod');
      if (chosenMethod === 'cod' && !activeSettings.cod_enabled) {
        await tx.rollback();
        return res.status(400).json({
          message: 'Cash on Delivery is currently disabled. Please complete an online prepaid payment.',
        });
      }
      if (['razorpay', 'online_optional'].includes(chosenMethod) && !activeSettings.online_payment_enabled) {
        await tx.rollback();
        return res.status(400).json({
          message: 'Online payment is currently disabled.',
        });
      }
      if (['upi', 'manual_upi'].includes(chosenMethod) && !activeSettings.online_payment_enabled && !activeSettings.upi_qr_enabled) {
        await tx.rollback();
        return res.status(400).json({
          message: 'Online UPI payment is currently disabled.',
        });
      }

      const safeMethod = chosenMethod === 'online_optional' ? 'razorpay' : chosenMethod;
      const cleanUtr = upi_utr ? String(upi_utr).trim() : null;

      const order = await Order.create(
        {
          order_number: orderNumber,
          customer_id: customer.id,
          customer_name,
          customer_email,
          customer_phone: normalizedPhone,
          shipping_address,
          city,
          state,
          pincode,
          landmark,
          subtotal_inr: subtotalRounded,
          delivery_charge_inr: deliveryCharge,
          discount_inr: discount,
          tax_inr: taxInr,
          total_inr: totalAmount,
          coupon_code: coupon ? coupon.code : null,
          order_channel,
          payment_method: safeMethod,
          upi_utr: cleanUtr,
          payment_status: 'Pending',
          order_status: 'Pending',
          stock_deducted: true,
          stock_restored: false,
          customer_notes,
        },
        { transaction: tx }
      );

      for (const line of preparedItems) {
        await OrderItem.create({ ...line, order_id: order.id }, { transaction: tx });
      }

      for (const adj of stockDeductions) {
        await InventoryTransaction.create(
          {
            product_id: adj.product_id,
            order_id: order.id,
            change_amount: adj.change_amount,
            previous_stock: adj.previous_stock,
            new_stock: adj.new_stock,
            reason: 'order_placed',
            note: `Order ${order.order_number} placed`,
          },
          { transaction: tx }
        );
      }

      if (coupon) {
        await coupon.update({ used_count: Number(coupon.used_count) + 1 }, { transaction: tx });
        await CouponUsage.create(
          {
            coupon_id: coupon.id,
            order_id: order.id,
            customer_id: customer.id,
            discount_applied_inr: discount,
          },
          { transaction: tx }
        );
      }

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: null,
          new_status: 'Pending',
          updated_by_name: 'Customer Checkout',
          note: cleanUtr
            ? `Order placed via UPI (UTR: ${cleanUtr}). Awaiting payment confirmation.`
            : 'Order placed. Awaiting UPI payment & verification.',
        },
        { transaction: tx }
      );

      const paymentRecord = await Payment.create(
        {
          order_id: order.id,
          method: safeMethod,
          gateway_name: safeMethod === 'razorpay' ? 'razorpay' : safeMethod === 'upi' ? 'upi_qr' : 'cod',
          amount_inr: totalAmount,
          status: 'Pending',
          transaction_reference: cleanUtr,
          notes:
            safeMethod === 'cod'
              ? 'Cash on Delivery order — collect payment upon delivery.'
              : safeMethod === 'razorpay'
                ? 'Awaiting Razorpay online payment verification.'
                : 'Awaiting UPI payment verification.',
        },
        { transaction: tx }
      );

      await ShippingDetail.create(
        {
          order_id: order.id,
          shipping_status: 'Pending Dispatch',
        },
        { transaction: tx }
      );

      const session_id = getSessionId(req);
      if (session_id) {
        await CartItem.destroy({ where: { session_id }, transaction: tx });
      }

      await tx.commit();

      // Create Razorpay gateway order if Razorpay method was selected and configured
      let razorpayOrder = null;
      if (safeMethod === 'razorpay') {
        const rzp = resolveRazorpayCredentials(activeSettings);
        if (rzp.configured) {
          const rzpData = await createRazorpayOrder({
            keyId: rzp.keyId,
            keySecret: rzp.keySecret,
            amountInr: totalAmount,
            receipt: orderNumber,
            notes: { order_number: orderNumber, customer_phone: normalizedPhone },
          });
          await paymentRecord.update({ gateway_order_id: rzpData.id });
          razorpayOrder = {
            id: rzpData.id,
            amount: rzpData.amount,
            currency: rzpData.currency,
            keyId: rzp.keyId,
          };
        }
      }

      const fullOrder = await Order.findByPk(order.id, {
        include: [
          { model: OrderItem, as: 'items' },
          { model: OrderStatusHistory, as: 'timeline' },
          { model: ShippingDetail, as: 'shipping' },
        ],
      });

      const upiId = activeSettings.upi_id || env.store.upiId;
      const payeeName = activeSettings.upi_payee_name || env.store.upiPayeeName;
      const upiUri = buildUpiPaymentUri({
        upiId,
        payeeName,
        amount: totalAmount,
        orderNumber,
      });

      // Dispatch WhatsApp Business notification (Cloud API if configured, else honest fallback)
      const whatsappNotification = await dispatchBusinessOrderNotification(
        fullOrder,
        activeSettings.whatsapp_number
      );

      return res.status(201).json({
        order: fullOrder,
        razorpayOrder,
        upiPayment: {
          upiId,
          payeeName,
          amount: totalAmount,
          orderNumber,
          upiUri,
        },
        whatsappNotification,
      });
    } catch (err) {
      if (!tx.finished) await tx.rollback();
      if (err.status) return res.status(err.status).json({ message: err.message });
      return next(err);
    }
  }
);

// Verified Customer Order Tracking (Requires Order Number + Checkout Mobile Number)
router.post(
  '/orders/track',
  [
    body('order_number').trim().notEmpty().withMessage('Order number is required.'),
    body('phone').trim().isLength({ min: 8, max: 20 }).withMessage('Checkout mobile number is required.'),
    handleValidation,
  ],
  async (req, res, next) => {
    try {
      const cleanOrderNumber = String(req.body.order_number).trim().toUpperCase();
      const normalizedInputPhone = normalizePhone(req.body.phone);

      const order = await Order.findOne({
        where: { order_number: cleanOrderNumber },
        include: [
          { model: OrderItem, as: 'items' },
          { model: OrderStatusHistory, as: 'timeline' },
          { model: ShippingDetail, as: 'shipping' },
        ],
        order: [[{ model: OrderStatusHistory, as: 'timeline' }, 'created_at', 'ASC']],
      });

      if (!order || normalizePhone(order.customer_phone) !== normalizedInputPhone) {
        return res.status(404).json({
          message: 'No matching order found. Please check your Order Number and mobile number.',
        });
      }

      const isUnpaidOnlineOrder =
        order.payment_method !== 'cod' &&
        ['Pending', 'Failed'].includes(order.payment_status) &&
        !['Cancelled', 'Returned', 'Refunded'].includes(order.order_status);

      let upiPayment = null;
      if (isUnpaidOnlineOrder) {
        const activeSettings = await getSettings();
        const upiId = activeSettings.upi_id || env.store.upiId;
        const payeeName = activeSettings.upi_payee_name || env.store.upiPayeeName;
        const amount = Number(order.total_inr);
        upiPayment = {
          payeeName,
          amount,
          orderNumber: order.order_number,
          upiUri: buildUpiPaymentUri({
            upiId,
            payeeName,
            amount,
            orderNumber: order.order_number,
          }),
        };
      }

      return res.json({ order, upiPayment });
    } catch (err) {
      return next(err);
    }
  }
);

// Razorpay Server-Side Signature Verification & Order Confirmation
router.post(
  '/payments/razorpay/verify',
  [
    body('order_number').trim().notEmpty(),
    body('razorpay_order_id').trim().notEmpty(),
    body('razorpay_payment_id').trim().notEmpty(),
    body('razorpay_signature').trim().notEmpty(),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction();
    try {
      const cleanOrderNumber = String(req.body.order_number).trim().toUpperCase();
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

      const [order, settings] = await Promise.all([
        Order.findOne({ where: { order_number: cleanOrderNumber }, transaction: tx, lock: tx.LOCK.UPDATE }),
        BusinessSetting.findOne({ transaction: tx }),
      ]);

      if (!order) {
        await tx.rollback();
        return res.status(404).json({ message: 'Order not found.' });
      }

      const payment = await Payment.findOne({ where: { order_id: order.id }, transaction: tx, lock: tx.LOCK.UPDATE });
      const rzp = resolveRazorpayCredentials(settings);
      const isValid =
        rzp.configured &&
        (!payment?.gateway_order_id || payment.gateway_order_id === razorpay_order_id) &&
        verifyRazorpaySignature({
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          keySecret: rzp.keySecret,
        });

      if (!isValid) {
        if (payment) {
          await payment.update(
            {
              status: 'Failed',
              failure_reason: 'Razorpay signature verification failed.',
            },
            { transaction: tx }
          );
        }
        await order.update({ payment_status: 'Failed' }, { transaction: tx });
        await OrderStatusHistory.create(
          {
            order_id: order.id,
            previous_status: order.order_status,
            new_status: order.order_status,
            updated_by_name: 'Razorpay Verification',
            note: 'Payment verification failed. Order remains unpaid.',
          },
          { transaction: tx }
        );
        await tx.commit();
        return res.status(400).json({ verified: false, message: 'Payment verification failed.' });
      }

      if (payment) {
        await payment.update(
          {
            status: 'Paid',
            gateway_name: 'razorpay',
            gateway_order_id: razorpay_order_id,
            gateway_payment_id: razorpay_payment_id,
            gateway_signature: razorpay_signature,
            transaction_reference: razorpay_payment_id,
            verified_at: new Date(),
            notes: 'Verified automatically via Razorpay HMAC-SHA256 signature.',
          },
          { transaction: tx }
        );
      }

      const prevOrderStatus = order.order_status;
      await order.update(
        {
          payment_status: 'Paid',
          order_status: prevOrderStatus === 'Pending' ? 'Confirmed' : prevOrderStatus,
        },
        { transaction: tx }
      );

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: prevOrderStatus,
          new_status: prevOrderStatus === 'Pending' ? 'Confirmed' : prevOrderStatus,
          updated_by_name: 'Razorpay Gateway',
          note: `Online payment verified (${razorpay_payment_id}). Order confirmed.`,
        },
        { transaction: tx }
      );

      await tx.commit();
      const updated = await Order.findByPk(order.id, {
        include: [
          { model: OrderItem, as: 'items' },
          { model: OrderStatusHistory, as: 'timeline' },
          { model: ShippingDetail, as: 'shipping' },
        ],
      });
      await sendOrderStatusEmail(updated, settings, {
        newStatus: updated.order_status,
        note: `Online payment verified (${razorpay_payment_id}).`,
      }).catch(() => {});
      return res.json({ verified: true, order: updated });
    } catch (err) {
      await tx.rollback();
      return next(err);
    }
  }
);

// Record Failed Online Payment (keeps order in Pending status, never confirmed)
router.post(
  '/payments/razorpay/failed',
  [
    body('order_number').trim().notEmpty(),
    body('phone').trim().isLength({ min: 8, max: 20 }),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction();
    try {
      const cleanOrderNumber = String(req.body.order_number).trim().toUpperCase();
      const order = await Order.findOne({ where: { order_number: cleanOrderNumber }, transaction: tx });
      if (!order || normalizePhone(order.customer_phone) !== normalizePhone(req.body.phone)) {
        await tx.rollback();
        return res.status(404).json({ message: 'Order verification failed.' });
      }
      const reason = String(req.body.reason || 'Payment cancelled or declined by bank/UPI app.').slice(0, 380);
      await order.update({ payment_status: 'Failed' }, { transaction: tx });
      const payment = await Payment.findOne({ where: { order_id: order.id }, transaction: tx });
      if (payment) {
        await payment.update({ status: 'Failed', failure_reason: reason }, { transaction: tx });
      }
      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: order.order_status,
          new_status: order.order_status,
          updated_by_name: 'Payment Gateway',
          note: `Online payment failed: ${reason}`,
        },
        { transaction: tx }
      );
      await tx.commit();
      return res.json({ recorded: true, payment_status: 'Failed', order_status: order.order_status });
    } catch (err) {
      await tx.rollback();
      return next(err);
    }
  }
);

// Customer submits UPI UTR / Transaction Reference after scanning QR
router.post(
  '/orders/:orderNumber/submit-utr',
  [
    body('phone').trim().isLength({ min: 8, max: 20 }).withMessage('Checkout mobile number is required.'),
    body('upi_utr').trim().isLength({ min: 6, max: 120 }).withMessage('Please enter a valid UPI UTR / Transaction ID.'),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction();
    try {
      const cleanOrderNumber = String(req.params.orderNumber).trim().toUpperCase();
      const order = await Order.findOne({
        where: { order_number: cleanOrderNumber },
        transaction: tx,
        lock: tx.LOCK.UPDATE,
      });
      if (!order || normalizePhone(order.customer_phone) !== normalizePhone(req.body.phone)) {
        await tx.rollback();
        return res.status(404).json({ message: 'Order verification failed.' });
      }

      const utr = String(req.body.upi_utr).trim();
      await order.update({ upi_utr: utr }, { transaction: tx });

      const payment = await Payment.findOne({ where: { order_id: order.id }, transaction: tx });
      if (payment) {
        await payment.update({ transaction_reference: utr }, { transaction: tx });
      }

      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: order.order_status,
          new_status: order.order_status,
          updated_by_name: 'Customer UPI Payment',
          note: `Customer submitted UPI UTR Reference: ${utr}. Awaiting admin verification.`,
        },
        { transaction: tx }
      );

      await tx.commit();
      return res.json({ order_number: order.order_number, upi_utr: utr, message: 'UPI UTR submitted for verification!' });
    } catch (err) {
      await tx.rollback();
      return next(err);
    }
  }
);

// Signed Public PDF Bill Download (used in Delivered WhatsApp message)
router.get('/orders/:orderNumber/invoice.pdf', async (req, res, next) => {
  try {
    const orderNumber = String(req.params.orderNumber).trim().toUpperCase();
    const { sig } = req.query;
    if (!verifyInvoiceToken(orderNumber, sig)) {
      return res.status(403).json({ message: 'Invalid or missing invoice signature.' });
    }
    const [order, settings] = await Promise.all([
      Order.findOne({
        where: { order_number: orderNumber },
        include: [
          { model: OrderItem, as: 'items' },
          { model: ShippingDetail, as: 'shipping' },
        ],
      }),
      BusinessSetting.findOne(),
    ]);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    return streamOrderInvoicePdf(res, order, settings);
  } catch (err) {
    return next(err);
  }
});

// Signed Local Delivery Partner Endpoints (Zero-login mobile task page)
router.get('/delivery/:orderNumber', async (req, res, next) => {
  try {
    const orderNumber = String(req.params.orderNumber).trim().toUpperCase();
    const { token } = req.query;
    if (!verifyDeliveryToken(orderNumber, token)) {
      return res.status(403).json({ message: 'Invalid or expired delivery partner link.' });
    }
    const order = await Order.findOne({
      where: { order_number: orderNumber },
      include: [
        { model: OrderItem, as: 'items', attributes: ['id', 'product_name', 'selected_color', 'quantity'] },
        { model: ShippingDetail, as: 'shipping' },
      ],
      attributes: [
        'id',
        'order_number',
        'customer_name',
        'customer_phone',
        'shipping_address',
        'landmark',
        'city',
        'state',
        'pincode',
        'total_inr',
        'payment_status',
        'order_status',
      ],
    });
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

router.post(
  '/delivery/:orderNumber/update',
  [
    body('token').notEmpty(),
    body('order_status').isIn(['Out for Delivery', 'Delivered']),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction();
    try {
      const orderNumber = String(req.params.orderNumber).trim().toUpperCase();
      if (!verifyDeliveryToken(orderNumber, req.body.token)) {
        await tx.rollback();
        return res.status(403).json({ message: 'Invalid delivery partner token.' });
      }
      const order = await Order.findOne({
        where: { order_number: orderNumber },
        transaction: tx,
        lock: tx.LOCK.UPDATE,
      });
      if (!order) {
        await tx.rollback();
        return res.status(404).json({ message: 'Order not found.' });
      }
      if (order.payment_method !== 'cod' && order.payment_status !== 'Paid') {
        await tx.rollback();
        return res.status(400).json({ message: 'Prepaid payment is not verified yet.' });
      }

      const prevStatus = order.order_status;
      const nextStatus = req.body.order_status;
      await order.update({ order_status: nextStatus }, { transaction: tx });
      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: prevStatus,
          new_status: nextStatus,
          updated_by_name: req.body.rider_name ? `Delivery Partner (${req.body.rider_name})` : 'Delivery Partner',
          note: req.body.note || `Marked ${nextStatus} by delivery partner.`,
        },
        { transaction: tx }
      );

      const shipping = await ShippingDetail.findOne({ where: { order_id: order.id }, transaction: tx });
      if (shipping) {
        await shipping.update(
          {
            shipping_status: nextStatus,
            delivered_at: nextStatus === 'Delivered' ? new Date() : shipping.delivered_at,
          },
          { transaction: tx }
        );
      }

      await tx.commit();
      const [fullOrder, settings] = await Promise.all([
        Order.findByPk(order.id, {
          include: [
            { model: OrderItem, as: 'items' },
            { model: ShippingDetail, as: 'shipping' },
            { model: OrderStatusHistory, as: 'timeline' },
          ],
        }),
        BusinessSetting.findOne(),
      ]);

      const [whatsapp, email] = await Promise.all([
        dispatchOrderStatusUpdateToCustomer(fullOrder, settings, {
          newStatus: nextStatus,
          note: req.body.note,
        }),
        sendOrderStatusEmail(fullOrder, settings, {
          newStatus: nextStatus,
          note: req.body.note,
        }),
      ]);

      return res.json({ order: fullOrder, notifications: { whatsapp, email } });
    } catch (err) {
      if (!tx.finished) await tx.rollback();
      return next(err);
    }
  }
);

// Dynamic Sitemap XML (Published Products only)
router.get('/sitemap.xml', async (_req, res, next) => {
  try {
    const baseUrl = env.clientUrl.replace(/\/$/, '');
    const [categories, products] = await Promise.all([
      Category.findAll({ where: { is_active: true }, attributes: ['slug', 'updated_at'] }),
      Product.findAll({
        where: { status: 'published', is_available: true },
        attributes: ['slug', 'updated_at'],
      }),
    ]);

    const escapeXml = (str) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const staticPages = ['', '/shop', '/about', '/contact', '/track-order', '/policy/return-policy', '/policy/privacy-policy'];
    const urls = [
      ...staticPages.map((p) => ({ loc: `${baseUrl}${p || '/'}`, lastmod: new Date().toISOString() })),
      ...categories.map((c) => ({
        loc: `${baseUrl}/shop/${encodeURIComponent(c.slug)}`,
        lastmod: c.updated_at?.toISOString() || new Date().toISOString(),
      })),
      ...products.map((p) => ({
        loc: `${baseUrl}/product/${encodeURIComponent(p.slug)}`,
        lastmod: p.updated_at?.toISOString() || new Date().toISOString(),
      })),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${escapeXml(u.lastmod)}</lastmod>
    <changefreq>weekly</changefreq>
  </url>`
  )
  .join('\n')}
</urlset>`;

    res.header('Content-Type', 'application/xml');
    res.send(xml);
  } catch (err) {
    next(err);
  }
});

export default router;
