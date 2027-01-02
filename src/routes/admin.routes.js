import { Router } from 'express';
import { Op, fn, col } from 'sequelize';
import { body } from 'express-validator';
import {
  sequelize,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  Customer,
  Category,
  Product,
  ProductImage,
  ProductVariant,
  Order,
  OrderItem,
  OrderStatusHistory,
  Payment,
  InventoryTransaction,
  Coupon,
  ShippingDetail,
  BusinessSetting,
  WhatsappNotification,
  CustomerMessage,
  Testimonial,
} from '../models/index.js';
import { requireAdmin } from '../middleware/auth.js';
import {
  handleValidation,
  slugify,
  parseVariantPriceOverride,
  buildProductSeoMetadata,
} from '../middleware/validate.js';
import {
  uploadProductPhotos,
  resolveUploadedFile,
  removeStoredImage,
} from '../middleware/upload.js';
import {
  toCsvString,
  streamOrderInvoicePdf,
  streamReportPdf,
} from '../services/pdf.service.js';
import {
  dispatchOrderStatusUpdateToCustomer,
  buildCourierTrackingUrl,
  buildRiderShareDetails,
} from '../services/whatsapp.service.js';
import { sendOrderStatusEmail } from '../services/email.service.js';
import { resolveRazorpayCredentials, refundRazorpayPayment } from '../services/razorpay.service.js';
import { notifyIndexNow } from '../services/indexnow.service.js';

const router = Router();
router.use(requireAdmin);

function buildDateFilter(startDate, endDate) {
  if (!startDate && !endDate) return null;
  const range = {};
  if (startDate) range[Op.gte] = new Date(`${startDate}T00:00:00.000Z`);
  if (endDate) range[Op.lte] = new Date(`${endDate}T23:59:59.999Z`);
  return range;
}

// 1. Real Database Analytics & Charts
router.get('/analytics', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const dateRange = buildDateFilter(startDate, endDate);
    const orderWhere = dateRange ? { created_at: dateRange } : {};

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);

    const [
      allOrders,
      allProducts,
      totalCustomers,
      todaysOrdersCount,
      newMessagesCount,
      orderItems,
      categories,
    ] = await Promise.all([
      Order.findAll({
        where: orderWhere,
        include: [{ model: OrderItem, as: 'items' }],
        order: [['created_at', 'DESC']],
      }),
      Product.findAll({
        include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
      }),
      Customer.count(),
      Order.count({ where: { created_at: { [Op.gte]: todayStart } } }),
      CustomerMessage.count({ where: { status: 'new' } }),
      OrderItem.findAll({
        include: [
          {
            model: Order,
            as: 'order',
            required: true,
            where: {
              ...orderWhere,
              order_status: { [Op.notIn]: ['Cancelled'] },
            },
            attributes: ['id', 'created_at', 'order_status'],
          },
          {
            model: Product,
            as: 'product',
            attributes: ['id', 'category_id'],
            include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
          },
        ],
      }),
      Category.findAll({ where: { is_active: true } }),
    ]);

    const statusCounts = {};
    for (const st of ORDER_STATUSES) statusCounts[st] = 0;

    let grossSalesInr = 0;
    let totalDiscountsInr = 0;
    let totalRefundsInr = 0;
    let monthlyRevenueInr = 0;

    const dailyMap = new Map();
    const weeklyMap = new Map();
    const monthlyMap = new Map();
    const yearlyMap = new Map();

    for (const ord of allOrders) {
      statusCounts[ord.order_status] = (statusCounts[ord.order_status] || 0) + 1;
      const ordDate = new Date(ord.created_at);
      const isCancelled = ord.order_status === 'Cancelled';
      const totalVal = Number(ord.total_inr || 0);
      const discountVal = Number(ord.discount_inr || 0);
      const refundVal =
        ord.order_status === 'Refunded' || ord.payment_status === 'Refunded'
          ? Number(ord.refunded_amount_inr || totalVal)
          : Number(ord.refunded_amount_inr || 0);

      if (!isCancelled) {
        grossSalesInr += Number(ord.subtotal_inr || 0) + Number(ord.delivery_charge_inr || 0) + Number(ord.tax_inr || 0);
        totalDiscountsInr += discountVal;
        totalRefundsInr += refundVal;
        const netOrder = Math.max(0, totalVal - refundVal);

        if (ordDate >= monthStart) {
          monthlyRevenueInr += netOrder;
        }

        const dayKey = ordDate.toISOString().slice(0, 10);
        dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + netOrder);

        // ISO-like week bucket (Monday start)
        const d = new Date(ordDate);
        const diff = d.getDate() - d.getDay() + (d.getDay() === 0 ? -6 : 1);
        d.setDate(diff);
        const weekKey = d.toISOString().slice(0, 10);
        weeklyMap.set(weekKey, (weeklyMap.get(weekKey) || 0) + netOrder);

        const monthKey = ordDate.toISOString().slice(0, 7);
        monthlyMap.set(monthKey, (monthlyMap.get(monthKey) || 0) + netOrder);

        const yearKey = String(ordDate.getFullYear());
        yearlyMap.set(yearKey, (yearlyMap.get(yearKey) || 0) + netOrder);
      }
    }

    const totalRevenueInr = Math.max(
      0,
      Number((grossSalesInr - totalDiscountsInr - totalRefundsInr).toFixed(2))
    );

    // Product & Inventory stats
    const activeProducts = allProducts.filter((p) => p.status === 'published' && p.is_available).length;
    const outOfStockProducts = allProducts.filter((p) => Number(p.stock_quantity) <= 0).length;
    const lowStockItems = allProducts
      .filter((p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold || 5))
      .map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        stock_quantity: p.stock_quantity,
        low_stock_threshold: p.low_stock_threshold,
        category: p.category?.name,
      }));

    // Best-selling products & category performance
    const productPerfMap = new Map();
    const categoryPerfMap = new Map();
    for (const c of categories) {
      categoryPerfMap.set(c.name, { category: c.name, units: 0, revenue: 0 });
    }

    for (const it of orderItems) {
      const pKey = it.product_sku || it.product_name;
      const prev = productPerfMap.get(pKey) || {
        product_id: it.product_id,
        sku: it.product_sku,
        name: it.product_name,
        unitsSold: 0,
        revenueInr: 0,
      };
      prev.unitsSold += Number(it.quantity);
      prev.revenueInr = Number((prev.revenueInr + Number(it.line_total_inr)).toFixed(2));
      productPerfMap.set(pKey, prev);

      const catName = it.product?.category?.name || 'Uncategorised';
      const catEntry = categoryPerfMap.get(catName) || { category: catName, units: 0, revenue: 0 };
      catEntry.units += Number(it.quantity);
      catEntry.revenue = Number((catEntry.revenue + Number(it.line_total_inr)).toFixed(2));
      categoryPerfMap.set(catName, catEntry);
    }

    const sortSeries = (map) =>
      Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([label, revenue]) => ({ label, revenue: Number(revenue.toFixed(2)) }));

    const bestSellingProducts = Array.from(productPerfMap.values())
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 8);

    const categoryPerformance = Array.from(categoryPerfMap.values()).sort(
      (a, b) => b.revenue - a.revenue
    );

    const orderStatusDistribution = ORDER_STATUSES.map((st) => ({
      status: st,
      count: statusCounts[st] || 0,
    })).filter((x) => x.count > 0);

    res.json({
      analytics: {
        grossSalesInr: Number(grossSalesInr.toFixed(2)),
        totalDiscountsInr: Number(totalDiscountsInr.toFixed(2)),
        totalRefundsInr: Number(totalRefundsInr.toFixed(2)),
        totalRevenueInr,
        monthlyRevenueInr: Number(monthlyRevenueInr.toFixed(2)),
        totalOrders: allOrders.length,
        todaysOrders: todaysOrdersCount,
        totalCustomers,
        totalProducts: allProducts.length,
        activeProducts,
        outOfStockProducts,
        lowStockCount: lowStockItems.length,
        lowStockItems,
        newMessages: newMessagesCount,
        statusCounts,
        orderStatusDistribution,
        charts: {
          dailySales: sortSeries(dailyMap),
          weeklySales: sortSeries(weeklyMap),
          monthlySales: sortSeries(monthlyMap),
          yearlySales: sortSeries(yearlyMap),
        },
        categoryPerformance,
        bestSellingProducts,
        recentOrders: allOrders.slice(0, 6),
      },
    });
  } catch (err) {
    next(err);
  }
});

// 2. Categories CRUD
router.get('/categories', async (_req, res, next) => {
  try {
    const categories = await Category.findAll({ order: [['display_order', 'ASC'], ['id', 'ASC']] });
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/categories',
  [body('name').trim().isLength({ min: 2, max: 120 }), handleValidation],
  async (req, res, next) => {
    try {
      const slug = slugify(req.body.slug || req.body.name);
      const exists = await Category.findOne({ where: { slug } });
      if (exists) return res.status(409).json({ message: 'Category slug already exists.' });
      const category = await Category.create({
        name: req.body.name,
        slug,
        description: req.body.description || null,
        display_order: Number(req.body.display_order || 0),
        is_active: req.body.is_active !== false,
      });
      if (category.is_active) {
        notifyIndexNow([`/shop/${encodeURIComponent(category.slug)}`, '/shop']).catch(() => {});
      }
      return res.status(201).json({ category });
    } catch (err) {
      return next(err);
    }
  }
);

router.put('/categories/:id', async (req, res, next) => {
  try {
    const category = await Category.findByPk(req.params.id);
    if (!category) return res.status(404).json({ message: 'Category not found.' });
    await category.update({
      name: req.body.name ?? category.name,
      slug: req.body.slug ? slugify(req.body.slug) : category.slug,
      description: req.body.description ?? category.description,
      display_order: req.body.display_order ?? category.display_order,
      is_active: req.body.is_active ?? category.is_active,
    });
    if (category.is_active) {
      notifyIndexNow([`/shop/${encodeURIComponent(category.slug)}`, '/shop']).catch(() => {});
    }
    return res.json({ category });
  } catch (err) {
    return next(err);
  }
});

router.delete('/categories/:id', async (req, res, next) => {
  try {
    const count = await Product.count({ where: { category_id: req.params.id } });
    if (count > 0) {
      return res.status(409).json({ message: 'Reassign or delete products in this category first.' });
    }
    await Category.destroy({ where: { id: req.params.id } });
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// 3. Products CRUD, Status, Stock & Variants
router.get('/products', async (_req, res, next) => {
  try {
    const products = await Product.findAll({
      include: [
        { model: Category, as: 'category', attributes: ['id', 'name', 'slug'] },
        { model: ProductImage, as: 'images' },
        { model: ProductVariant, as: 'variants' },
      ],
      order: [
        ['created_at', 'DESC'],
        [{ model: ProductImage, as: 'images' }, 'is_primary', 'DESC'],
      ],
    });
    res.json({ products });
  } catch (err) {
    next(err);
  }
});

const cleanOptionalText = (value) => {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
};

async function generateUniqueProductSlug(name, excludeId = null) {
  const base = slugify(name) || `crochet-product-${Date.now()}`;
  let candidate = base;
  let counter = 1;
  while (true) {
    const where = excludeId ? { slug: candidate, id: { [Op.ne]: excludeId } } : { slug: candidate };
    const found = await Product.findOne({ where, paranoid: false });
    if (!found) return candidate;
    counter += 1;
    candidate = `${base}-${counter}`;
  }
}

router.post(
  '/products',
  [
    body('name').trim().isLength({ min: 2, max: 180 }).withMessage('Product name is required.'),
    body('sku').optional({ nullable: true, checkFalsy: true }).trim().isLength({ min: 2, max: 64 }),
    body('category_id').isInt({ min: 1 }).withMessage('Category is required.'),
    body('price_inr').isFloat({ min: 1 }).withMessage('Selling price must be positive.'),
    body('description').trim().isLength({ min: 5 }).withMessage('Description is required.'),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction();
    try {
      const slug = await generateUniqueProductSlug(req.body.slug || req.body.name);
      const sku = (req.body.sku || `VCC-${Date.now().toString().slice(-6)}`).trim().toUpperCase();
      const existingSku = await Product.findOne({ where: { sku }, paranoid: false, transaction: tx });
      if (existingSku) {
        await tx.rollback();
        return res.status(409).json({ message: `SKU "${sku}" already exists.` });
      }

      const initialStock = Math.max(0, Number(req.body.stock_quantity ?? 0));
      const mrp = req.body.mrp_inr ? Number(req.body.mrp_inr) : null;
      const categoryRecord = await Category.findByPk(Number(req.body.category_id), { transaction: tx });
      const seoMeta = buildProductSeoMetadata({
        name: req.body.name,
        categoryName: categoryRecord?.name || '',
        shortDescription: req.body.short_description,
        description: req.body.description,
        primaryColor: req.body.primary_color,
        variants: req.body.variants,
        sizeLabel: req.body.size_label,
        material: req.body.material,
        metaTitle: req.body.meta_title,
        metaDescription: req.body.meta_description,
        metaKeywords: req.body.meta_keywords,
      });

      const product = await Product.create(
        {
          category_id: Number(req.body.category_id),
          sku,
          name: req.body.name,
          slug,
          short_description: cleanOptionalText(req.body.short_description),
          description: req.body.description,
          mrp_inr: mrp,
          price_inr: Number(req.body.price_inr),
          compare_at_price_inr: mrp || (req.body.compare_at_price_inr ? Number(req.body.compare_at_price_inr) : null),
          dimensions: cleanOptionalText(req.body.dimensions),
          size_label: cleanOptionalText(req.body.size_label),
          weight_grams:
            req.body.weight_grams !== undefined && req.body.weight_grams !== '' && req.body.weight_grams !== null
              ? Number(req.body.weight_grams)
              : null,
          primary_color: cleanOptionalText(req.body.primary_color),
          material:
            req.body.material === undefined
              ? '100% Soft Cotton / Milk Cotton Yarn'
              : cleanOptionalText(req.body.material),
          care_instructions:
            req.body.care_instructions === undefined
              ? 'Gentle hand wash in cold water; dry flat in shade.'
              : cleanOptionalText(req.body.care_instructions),
          stock_quantity: initialStock,
          low_stock_threshold: Number(req.body.low_stock_threshold ?? 5),
          status: ['published', 'draft', 'disabled'].includes(req.body.status) ? req.body.status : 'published',
          is_available: req.body.is_available !== false,
          is_featured: Boolean(req.body.is_featured),
          is_best_seller: Boolean(req.body.is_best_seller),
          is_new_arrival: req.body.is_new_arrival !== false,
          allow_customization: req.body.allow_customization !== false,
          meta_title: seoMeta.meta_title,
          meta_description: seoMeta.meta_description,
          meta_keywords: seoMeta.meta_keywords,
        },
        { transaction: tx }
      );

      if (initialStock > 0) {
        await InventoryTransaction.create(
          {
            product_id: product.id,
            change_amount: initialStock,
            previous_stock: 0,
            new_stock: initialStock,
            reason: 'initial_stock',
            note: 'Initial product stock',
            admin_id: req.admin.id,
          },
          { transaction: tx }
        );
      }

      if (Array.isArray(req.body.variants)) {
        for (const v of req.body.variants) {
          if (!v?.color_name) continue;
          await ProductVariant.create(
            {
              product_id: product.id,
              color_name: String(v.color_name).trim(),
              color_hex: v.color_hex || '#B69AD8',
              size_label: cleanOptionalText(v.size_label),
              price_override_inr: parseVariantPriceOverride(v.price_override_inr),
              image_url: cleanOptionalText(v.image_url),
              stock_quantity: Number(v.stock_quantity ?? initialStock),
              is_available: v.is_available !== false,
            },
            { transaction: tx }
          );
        }
      }

      await tx.commit();
      const created = await Product.findByPk(product.id, {
        include: [
          { model: Category, as: 'category' },
          { model: ProductImage, as: 'images' },
          { model: ProductVariant, as: 'variants' },
        ],
      });
      if (created?.status === 'published' && created?.is_available) {
        notifyIndexNow([`/product/${encodeURIComponent(created.slug)}`, '/shop', '/']).catch(() => {});
      }
      return res.status(201).json({ product: created });
    } catch (err) {
      await tx.rollback();
      return next(err);
    }
  }
);

router.put('/products/:id', async (req, res, next) => {
  const tx = await sequelize.transaction();
  try {
    const product = await Product.findByPk(req.params.id, { transaction: tx });
    if (!product) {
      await tx.rollback();
      return res.status(404).json({ message: 'Product not found.' });
    }

    const slug =
      req.body.name && req.body.name !== product.name && !req.body.slug
        ? await generateUniqueProductSlug(req.body.name, product.id)
        : product.slug;

    const newSku = req.body.sku ? String(req.body.sku).trim().toUpperCase() : product.sku;
    if (newSku !== product.sku) {
      const dup = await Product.findOne({
        where: { sku: newSku, id: { [Op.ne]: product.id } },
        paranoid: false,
        transaction: tx,
      });
      if (dup) {
        await tx.rollback();
        return res.status(409).json({ message: `SKU "${newSku}" already exists.` });
      }
    }

    const prevStock = Number(product.stock_quantity);
    const nextStock =
      req.body.stock_quantity !== undefined ? Math.max(0, Number(req.body.stock_quantity)) : prevStock;

    const mrp =
      req.body.mrp_inr !== undefined
        ? req.body.mrp_inr
          ? Number(req.body.mrp_inr)
          : null
        : product.mrp_inr;

    const nextCategoryId = req.body.category_id ? Number(req.body.category_id) : product.category_id;
    const nextCategory = await Category.findByPk(nextCategoryId, { transaction: tx });
    const seoMeta = buildProductSeoMetadata({
      name: req.body.name ?? product.name,
      categoryName: nextCategory?.name || '',
      shortDescription:
        req.body.short_description !== undefined ? req.body.short_description : product.short_description,
      description: req.body.description ?? product.description,
      primaryColor: req.body.primary_color !== undefined ? req.body.primary_color : product.primary_color,
      variants: Array.isArray(req.body.variants) ? req.body.variants : [],
      sizeLabel: req.body.size_label !== undefined ? req.body.size_label : product.size_label,
      material: req.body.material !== undefined ? req.body.material : product.material,
      metaTitle: req.body.meta_title !== undefined ? req.body.meta_title : product.meta_title,
      metaDescription:
        req.body.meta_description !== undefined ? req.body.meta_description : product.meta_description,
      metaKeywords: req.body.meta_keywords !== undefined ? req.body.meta_keywords : product.meta_keywords,
    });

    await product.update(
      {
        category_id: nextCategoryId,
        sku: newSku,
        name: req.body.name ?? product.name,
        slug,
        short_description:
          req.body.short_description !== undefined
            ? cleanOptionalText(req.body.short_description)
            : product.short_description,
        description: req.body.description ?? product.description,
        mrp_inr: mrp,
        price_inr: req.body.price_inr !== undefined ? Number(req.body.price_inr) : product.price_inr,
        compare_at_price_inr: req.body.mrp_inr !== undefined ? mrp : product.compare_at_price_inr,
        dimensions:
          req.body.dimensions !== undefined ? cleanOptionalText(req.body.dimensions) : product.dimensions,
        size_label:
          req.body.size_label !== undefined ? cleanOptionalText(req.body.size_label) : product.size_label,
        weight_grams:
          req.body.weight_grams !== undefined
            ? req.body.weight_grams !== '' && req.body.weight_grams !== null
              ? Number(req.body.weight_grams)
              : null
            : product.weight_grams,
        primary_color:
          req.body.primary_color !== undefined
            ? cleanOptionalText(req.body.primary_color)
            : product.primary_color,
        material: req.body.material !== undefined ? cleanOptionalText(req.body.material) : product.material,
        care_instructions:
          req.body.care_instructions !== undefined
            ? cleanOptionalText(req.body.care_instructions)
            : product.care_instructions,
        stock_quantity: nextStock,
        low_stock_threshold:
          req.body.low_stock_threshold !== undefined
            ? Number(req.body.low_stock_threshold)
            : product.low_stock_threshold,
        status: ['published', 'draft', 'disabled'].includes(req.body.status)
          ? req.body.status
          : product.status,
        is_available: req.body.is_available !== undefined ? Boolean(req.body.is_available) : product.is_available,
        is_featured: req.body.is_featured !== undefined ? Boolean(req.body.is_featured) : product.is_featured,
        is_best_seller:
          req.body.is_best_seller !== undefined ? Boolean(req.body.is_best_seller) : product.is_best_seller,
        is_new_arrival:
          req.body.is_new_arrival !== undefined ? Boolean(req.body.is_new_arrival) : product.is_new_arrival,
        allow_customization:
          req.body.allow_customization !== undefined
            ? Boolean(req.body.allow_customization)
            : product.allow_customization,
        meta_title: seoMeta.meta_title,
        meta_description: seoMeta.meta_description,
        meta_keywords: seoMeta.meta_keywords,
      },
      { transaction: tx }
    );

    if (nextStock !== prevStock) {
      await InventoryTransaction.create(
        {
          product_id: product.id,
          change_amount: nextStock - prevStock,
          previous_stock: prevStock,
          new_stock: nextStock,
          reason: 'manual_adjustment',
          note: req.body.stock_note || 'Updated via product editor',
          admin_id: req.admin.id,
        },
        { transaction: tx }
      );
    }

    if (Array.isArray(req.body.variants)) {
      const existingVariants = await ProductVariant.findAll({
        where: { product_id: product.id },
        transaction: tx,
      });
      const existingById = new Map(existingVariants.map((ev) => [Number(ev.id), ev]));
      const keptIds = new Set();

      for (const v of req.body.variants) {
        if (!v?.color_name) continue;
        const payload = {
          color_name: String(v.color_name).trim(),
          color_hex: v.color_hex || '#B69AD8',
          size_label: cleanOptionalText(v.size_label),
          price_override_inr: parseVariantPriceOverride(v.price_override_inr),
          stock_quantity: Number(v.stock_quantity ?? nextStock),
          is_available: v.is_available !== false,
        };
        if (v.image_url !== undefined) {
          payload.image_url = cleanOptionalText(v.image_url);
        }

        const vid = v.id ? Number(v.id) : null;
        if (vid && existingById.has(vid)) {
          await existingById.get(vid).update(payload, { transaction: tx });
          keptIds.add(vid);
        } else {
          const createdVar = await ProductVariant.create(
            {
              product_id: product.id,
              ...payload,
              image_url: cleanOptionalText(v.image_url),
            },
            { transaction: tx }
          );
          keptIds.add(Number(createdVar.id));
        }
      }

      const toRemoveIds = existingVariants
        .map((ev) => Number(ev.id))
        .filter((id) => !keptIds.has(id));
      if (toRemoveIds.length > 0) {
        await ProductImage.update(
          { variant_id: null },
          { where: { product_id: product.id, variant_id: toRemoveIds }, transaction: tx }
        );
        await ProductVariant.destroy({
          where: { product_id: product.id, id: toRemoveIds },
          transaction: tx,
        });
      }
    }

    await tx.commit();
    const updated = await Product.findByPk(product.id, {
      include: [
        { model: Category, as: 'category' },
        { model: ProductImage, as: 'images' },
        { model: ProductVariant, as: 'variants' },
      ],
    });
    if (updated?.status === 'published' && updated?.is_available) {
      notifyIndexNow([`/product/${encodeURIComponent(updated.slug)}`, '/shop', '/']).catch(() => {});
    }
    return res.json({ product: updated });
  } catch (err) {
    await tx.rollback();
    return next(err);
  }
});

// Soft-delete product (historical order_items remain intact) & clean up stored images
router.delete('/products/:id', async (req, res, next) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });

    const images = await ProductImage.findAll({ where: { product_id: product.id } });
    let removedImages = 0;
    for (const img of images) {
      const sharedElsewhere = img.public_id
        ? await ProductImage.count({
            where: { public_id: img.public_id, product_id: { [Op.ne]: product.id } },
          })
        : 0;
      if (sharedElsewhere === 0) {
        const result = await removeStoredImage(img);
        if (result?.deleted) removedImages += 1;
      }
    }

    await ProductImage.destroy({ where: { product_id: product.id } });
    await ProductVariant.update({ image_url: null }, { where: { product_id: product.id } });
    await product.update({ status: 'disabled', is_available: false });
    await product.destroy(); // Sets deleted_at via paranoid: true
    return res.json({ deleted: true, imagesRemoved: images.length, storageDeleted: removedImages });
  } catch (err) {
    return next(err);
  }
});

// 4. Inventory Management & Stock Adjustment
router.get('/inventory', async (_req, res, next) => {
  try {
    const [products, transactions] = await Promise.all([
      Product.findAll({
        include: [{ model: Category, as: 'category', attributes: ['id', 'name'] }],
        order: [['stock_quantity', 'ASC']],
      }),
      InventoryTransaction.findAll({
        include: [
          { model: Product, as: 'product', attributes: ['id', 'name', 'sku'], paranoid: false },
          { model: Order, as: 'order', attributes: ['id', 'order_number'], paranoid: false },
        ],
        order: [['created_at', 'DESC']],
        limit: 100,
      }),
    ]);

    const lowStock = products.filter(
      (p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= Number(p.low_stock_threshold || 5)
    );
    const outOfStock = products.filter((p) => Number(p.stock_quantity) <= 0);

    res.json({ products, lowStock, outOfStock, transactions });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/products/:id/adjust-stock',
  [
    body('change_amount').isInt().withMessage('Stock adjustment amount must be an integer.'),
    handleValidation,
  ],
  async (req, res, next) => {
    const tx = await sequelize.transaction();
    try {
      const product = await Product.findByPk(req.params.id, { transaction: tx, lock: tx.LOCK.UPDATE });
      if (!product) {
        await tx.rollback();
        return res.status(404).json({ message: 'Product not found.' });
      }
      const prev = Number(product.stock_quantity);
      const delta = Number(req.body.change_amount);
      const nextStock = Math.max(0, prev + delta);

      await product.update({ stock_quantity: nextStock }, { transaction: tx });
      const log = await InventoryTransaction.create(
        {
          product_id: product.id,
          change_amount: nextStock - prev,
          previous_stock: prev,
          new_stock: nextStock,
          reason: 'manual_adjustment',
          note: req.body.note || 'Manual admin stock adjustment',
          admin_id: req.admin.id,
        },
        { transaction: tx }
      );
      await tx.commit();
      return res.json({ product, transaction: log });
    } catch (err) {
      await tx.rollback();
      return next(err);
    }
  }
);

// 5. Product Multi-Image Upload (Cloudinary or Multer)
router.post('/products/:id/images', uploadProductPhotos.array('images', 10), async (req, res, next) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });

    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ message: 'Select at least one photograph to upload.' });
    }

    const existingCount = await ProductImage.count({ where: { product_id: product.id } });
    const displayStyle = ['white-bg', 'lavender-bg', 'lifestyle', 'closeup'].includes(req.body.display_style)
      ? req.body.display_style
      : 'lavender-bg';

    let targetVariant = null;
    if (req.body.variant_id !== undefined && req.body.variant_id !== null && String(req.body.variant_id).trim() !== '') {
      const vid = Number(req.body.variant_id);
      targetVariant = await ProductVariant.findOne({ where: { id: vid, product_id: product.id } });
      if (!targetVariant) {
        return res.status(400).json({ message: 'Selected variant does not belong to this product.' });
      }
    }

    const createdImages = [];
    for (let i = 0; i < files.length; i += 1) {
      const stored = await resolveUploadedFile(files[i]);
      const record = await ProductImage.create({
        product_id: product.id,
        variant_id: targetVariant ? targetVariant.id : null,
        image_url: stored.image_url,
        public_id: stored.public_id,
        alt_text:
          req.body.alt_text ||
          `${product.name}${targetVariant ? ` - ${targetVariant.color_name}` : ''} handmade crochet photograph`,
        display_style: displayStyle,
        is_primary: existingCount === 0 && i === 0,
        sort_order: existingCount + i,
      });
      createdImages.push(record);
    }

    if (targetVariant && createdImages[0]) {
      const currentStillExists = targetVariant.image_url
        ? await ProductImage.count({
            where: { product_id: product.id, image_url: targetVariant.image_url },
          })
        : 0;
      if (!targetVariant.image_url || currentStillExists === 0) {
        await targetVariant.update({ image_url: createdImages[0].image_url });
      }
    }

    return res.status(201).json({ images: createdImages });
  } catch (err) {
    return next(err);
  }
});

router.put('/products/:id/images/:imageId/variant', async (req, res, next) => {
  try {
    const image = await ProductImage.findOne({
      where: { id: req.params.imageId, product_id: req.params.id },
    });
    if (!image) return res.status(404).json({ message: 'Image not found.' });

    const previousVariantId = image.variant_id ? Number(image.variant_id) : null;
    let variantId = null;
    let targetVariant = null;
    if (req.body.variant_id !== undefined && req.body.variant_id !== null && String(req.body.variant_id).trim() !== '') {
      variantId = Number(req.body.variant_id);
      targetVariant = await ProductVariant.findOne({ where: { id: variantId, product_id: req.params.id } });
      if (!targetVariant) {
        return res.status(400).json({ message: 'Selected variant does not belong to this product.' });
      }
    }

    await image.update({ variant_id: variantId });

    if (previousVariantId && previousVariantId !== variantId) {
      const prevVariant = await ProductVariant.findOne({
        where: { id: previousVariantId, product_id: req.params.id },
      });
      if (prevVariant && prevVariant.image_url === image.image_url) {
        const replacement = await ProductImage.findOne({
          where: { product_id: req.params.id, variant_id: previousVariantId },
          order: [['sort_order', 'ASC'], ['id', 'ASC']],
        });
        await prevVariant.update({ image_url: replacement ? replacement.image_url : null });
      }
    }

    if (targetVariant) {
      const currentStillExists = targetVariant.image_url
        ? await ProductImage.count({
            where: { product_id: req.params.id, image_url: targetVariant.image_url },
          })
        : 0;
      if (!targetVariant.image_url || currentStillExists === 0) {
        await targetVariant.update({ image_url: image.image_url });
      }
    }
    return res.json({ image });
  } catch (err) {
    return next(err);
  }
});

router.put('/products/:id/images/:imageId/primary', async (req, res, next) => {
  try {
    const image = await ProductImage.findOne({
      where: { id: req.params.imageId, product_id: req.params.id },
    });
    if (!image) return res.status(404).json({ message: 'Image not found.' });

    await ProductImage.update({ is_primary: false }, { where: { product_id: req.params.id } });
    await image.update({ is_primary: true });
    return res.json({ image });
  } catch (err) {
    return next(err);
  }
});

router.delete('/products/:id/images/:imageId', async (req, res, next) => {
  try {
    const image = await ProductImage.findOne({
      where: { id: req.params.imageId, product_id: req.params.id },
    });
    if (!image) return res.status(404).json({ message: 'Image not found.' });

    await removeStoredImage(image);
    const wasPrimary = image.is_primary;
    const deletedUrl = image.image_url;
    await image.destroy();

    const affectedVariants = await ProductVariant.findAll({
      where: { product_id: req.params.id, image_url: deletedUrl },
    });
    for (const v of affectedVariants) {
      const replacement = await ProductImage.findOne({
        where: { product_id: req.params.id, variant_id: v.id },
        order: [['sort_order', 'ASC'], ['id', 'ASC']],
      });
      await v.update({ image_url: replacement ? replacement.image_url : null });
    }

    if (wasPrimary) {
      const nextImg = await ProductImage.findOne({
        where: { product_id: req.params.id },
        order: [['sort_order', 'ASC']],
      });
      if (nextImg) await nextImg.update({ is_primary: true });
    }
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

// 6. Advanced Order Management (Search, Filters, Timeline, Shipping, Payments, PDF Invoice)
router.get('/orders', async (req, res, next) => {
  try {
    const { status, paymentStatus, search, startDate, endDate } = req.query;
    const where = {};

    if (status && status !== 'all') where.order_status = status;
    if (paymentStatus && paymentStatus !== 'all') where.payment_status = paymentStatus;
    const dateRange = buildDateFilter(startDate, endDate);
    if (dateRange) where.created_at = dateRange;

    if (search && String(search).trim()) {
      const q = `%${String(search).trim()}%`;
      where[Op.or] = [
        { order_number: { [Op.like]: q } },
        { customer_name: { [Op.like]: q } },
        { customer_phone: { [Op.like]: q } },
      ];
    }

    const orders = await Order.findAll({
      where,
      include: [
        { model: OrderItem, as: 'items' },
        { model: ShippingDetail, as: 'shipping' },
        { model: OrderStatusHistory, as: 'timeline' },
        { model: WhatsappNotification, as: 'whatsappLogs' },
      ],
      order: [
        ['created_at', 'DESC'],
        [{ model: OrderStatusHistory, as: 'timeline' }, 'created_at', 'ASC'],
      ],
    });
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [
        { model: Customer, as: 'customer' },
        { model: OrderItem, as: 'items' },
        { model: OrderStatusHistory, as: 'timeline' },
        { model: ShippingDetail, as: 'shipping' },
        { model: Payment, as: 'payments' },
        { model: WhatsappNotification, as: 'whatsappLogs' },
      ],
      order: [[{ model: OrderStatusHistory, as: 'timeline' }, 'created_at', 'ASC']],
    });
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    const riderShare = buildRiderShareDetails(order);
    return res.json({ order, riderShare });
  } catch (err) {
    return next(err);
  }
});

router.put('/orders/:id/status', async (req, res, next) => {
  const tx = await sequelize.transaction();
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [{ model: OrderItem, as: 'items' }],
      transaction: tx,
      lock: tx.LOCK.UPDATE,
    });
    if (!order) {
      await tx.rollback();
      return res.status(404).json({ message: 'Order not found.' });
    }

    const { order_status, note = null, refunded_amount_inr } = req.body;
    if (!order_status || !ORDER_STATUSES.includes(order_status)) {
      await tx.rollback();
      return res.status(400).json({ message: 'Invalid order status.' });
    }

    // Prepaid orders require verified payment before processing/delivery.
    // COD orders (when cod_enabled in future) are managed separately and paid on delivery.
    const PROCESSING_STAGES = [
      'Confirmed',
      'Processing',
      'Packed',
      'Shipped',
      'Out for Delivery',
      'Delivered',
    ];
    if (
      order.payment_method !== 'cod' &&
      PROCESSING_STAGES.includes(order_status) &&
      order.payment_status !== 'Paid'
    ) {
      await tx.rollback();
      return res.status(400).json({
        message: 'Prepaid orders cannot be confirmed or dispatched until payment is verified.',
      });
    }

    const prevStatus = order.order_status;
    const updates = { order_status };

    // Restore stock on eligible cancellation / return if not already restored
    if (
      ['Cancelled', 'Returned'].includes(order_status) &&
      order.stock_deducted &&
      !order.stock_restored
    ) {
      for (const item of order.items || []) {
        if (!item.product_id) continue;
        const prod = await Product.findByPk(item.product_id, {
          transaction: tx,
          lock: tx.LOCK.UPDATE,
          paranoid: false,
        });
        if (!prod) continue;
        const prevStock = Number(prod.stock_quantity);
        const newStock = prevStock + Number(item.quantity);
        await prod.update({ stock_quantity: newStock }, { transaction: tx });
        await InventoryTransaction.create(
          {
            product_id: prod.id,
            order_id: order.id,
            change_amount: Number(item.quantity),
            previous_stock: prevStock,
            new_stock: newStock,
            reason: order_status === 'Cancelled' ? 'order_cancelled' : 'return_restock',
            note: `Stock restored on ${order_status} for ${order.order_number}`,
            admin_id: req.admin.id,
          },
          { transaction: tx }
        );
      }
      updates.stock_restored = true;
    }

    if (order_status === 'Refunded') {
      updates.payment_status = 'Refunded';
      updates.refunded_amount_inr =
        refunded_amount_inr !== undefined ? Number(refunded_amount_inr) : Number(order.total_inr);
    }

    await order.update(updates, { transaction: tx });

    await OrderStatusHistory.create(
      {
        order_id: order.id,
        previous_status: prevStatus,
        new_status: order_status,
        updated_by_admin_id: req.admin.id,
        updated_by_name: req.admin.name,
        note: note || `Status updated from ${prevStatus} to ${order_status}`,
      },
      { transaction: tx }
    );

    // Sync ShippingDetail timestamps automatically
    const shipping = await ShippingDetail.findOne({ where: { order_id: order.id }, transaction: tx });
    if (shipping) {
      const shipUpdates = { shipping_status: order_status };
      if (order_status === 'Shipped' && !shipping.shipped_at) shipUpdates.shipped_at = new Date();
      if (order_status === 'Delivered' && !shipping.delivered_at) shipUpdates.delivered_at = new Date();
      await shipping.update(shipUpdates, { transaction: tx });
    }

    await tx.commit();
    const updatedOrder = await Order.findByPk(order.id, {
      include: [
        { model: OrderItem, as: 'items' },
        { model: OrderStatusHistory, as: 'timeline' },
        { model: ShippingDetail, as: 'shipping' },
        { model: Payment, as: 'payments' },
        { model: WhatsappNotification, as: 'whatsappLogs' },
      ],
      order: [[{ model: OrderStatusHistory, as: 'timeline' }, 'created_at', 'ASC']],
    });

    // Notify customer via WhatsApp & Email (when customer gave email) on EVERY status change
    let statusNotifications = null;
    let deliveryBillWhatsapp = null;
    if (order_status !== prevStatus) {
      const settings = await BusinessSetting.findOne();
      const [waResult, emailResult] = await Promise.all([
        dispatchOrderStatusUpdateToCustomer(updatedOrder, settings, {
          newStatus: order_status,
          note,
        }),
        sendOrderStatusEmail(updatedOrder, settings, {
          newStatus: order_status,
          note,
        }),
      ]);
      statusNotifications = { whatsapp: waResult, email: emailResult };
      if (order_status === 'Delivered') {
        deliveryBillWhatsapp = waResult;
      }
      await updatedOrder.reload({
        include: [
          { model: OrderItem, as: 'items' },
          { model: OrderStatusHistory, as: 'timeline' },
          { model: ShippingDetail, as: 'shipping' },
          { model: Payment, as: 'payments' },
          { model: WhatsappNotification, as: 'whatsappLogs' },
        ],
      });
    }

    return res.json({
      order: updatedOrder,
      deliveryBillWhatsapp,
      notifications: statusNotifications,
    });
  } catch (err) {
    await tx.rollback();
    return next(err);
  }
});

// Manual UPI Payment Verification (Auto-confirms Pending orders when Paid)
router.put('/orders/:id/payment', async (req, res, next) => {
  const tx = await sequelize.transaction();
  try {
    const order = await Order.findByPk(req.params.id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!order) {
      await tx.rollback();
      return res.status(404).json({ message: 'Order not found.' });
    }
    const { payment_status, transaction_reference = null, notes = null } = req.body;
    if (!PAYMENT_STATUSES.includes(payment_status)) {
      await tx.rollback();
      return res.status(400).json({ message: 'Invalid payment status.' });
    }

    const orderUpdates = {
      payment_status,
      upi_utr: transaction_reference ?? order.upi_utr,
      refunded_amount_inr:
        payment_status === 'Refunded'
          ? Number(req.body.refunded_amount_inr || order.total_inr)
          : order.refunded_amount_inr,
    };

    const shouldAutoConfirm = payment_status === 'Paid' && order.order_status === 'Pending';
    if (shouldAutoConfirm) {
      orderUpdates.order_status = 'Confirmed';
    }

    await order.update(orderUpdates, { transaction: tx });

    const payment = await Payment.findOne({ where: { order_id: order.id }, transaction: tx });
    if (payment) {
      await payment.update(
        {
          status: payment_status,
          transaction_reference: transaction_reference ?? payment.transaction_reference,
          verified_by_admin_id: payment_status === 'Paid' ? req.admin.id : payment.verified_by_admin_id,
          verified_at: payment_status === 'Paid' ? new Date() : payment.verified_at,
          notes: notes ?? payment.notes,
        },
        { transaction: tx }
      );
    }

    if (shouldAutoConfirm) {
      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: 'Pending',
          new_status: 'Confirmed',
          updated_by_admin_id: req.admin.id,
          updated_by_name: req.admin.name,
          note: `UPI payment verified${transaction_reference ? ` (UTR: ${transaction_reference})` : ''} — Order confirmed for processing.`,
        },
        { transaction: tx }
      );
    }

    await tx.commit();
    let notifications = null;
    if (shouldAutoConfirm) {
      const [fullOrd, settings] = await Promise.all([
        Order.findByPk(order.id, {
          include: [
            { model: OrderItem, as: 'items' },
            { model: ShippingDetail, as: 'shipping' },
          ],
        }),
        BusinessSetting.findOne(),
      ]);
      const confirmNote = `UPI payment verified${transaction_reference ? ` (UTR: ${transaction_reference})` : ''}. Order confirmed!`;
      const [whatsapp, email] = await Promise.all([
        dispatchOrderStatusUpdateToCustomer(fullOrd, settings, {
          newStatus: 'Confirmed',
          note: confirmNote,
        }),
        sendOrderStatusEmail(fullOrd, settings, {
          newStatus: 'Confirmed',
          note: confirmNote,
        }),
      ]);
      notifications = { whatsapp, email };
    }
    return res.json({ order, autoConfirmed: shouldAutoConfirm, notifications });
  } catch (err) {
    await tx.rollback();
    return next(err);
  }
});

// Courier & Shipping Tracking Update
router.put('/orders/:id/shipping', async (req, res, next) => {
  try {
    const order = await Order.findByPk(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });

    const [shipping] = await ShippingDetail.findOrCreate({
      where: { order_id: order.id },
      defaults: { order_id: order.id },
    });

    const courierName = req.body.courier_name ?? shipping.courier_name;
    const trackingNumber = req.body.tracking_number ?? shipping.tracking_number;
    const autoUrl =
      req.body.tracking_url && String(req.body.tracking_url).trim()
        ? req.body.tracking_url.trim()
        : buildCourierTrackingUrl(courierName, trackingNumber) || shipping.tracking_url;

    await shipping.update({
      courier_name: courierName,
      tracking_number: trackingNumber,
      tracking_url: autoUrl || null,
      shipping_status: req.body.shipping_status ?? shipping.shipping_status,
      notes: req.body.notes ?? shipping.notes,
    });

    const riderShare = buildRiderShareDetails(order, req.body.rider_phone);
    return res.json({ shipping, riderShare });
  } catch (err) {
    return next(err);
  }
});

// Download PDF Invoice
router.get('/orders/:id/invoice.pdf', async (req, res, next) => {
  try {
    const [order, settings] = await Promise.all([
      Order.findByPk(req.params.id, {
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

// 7. Customer Records Management
router.get('/customers', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.search && String(req.query.search).trim()) {
      const q = `%${String(req.query.search).trim()}%`;
      where[Op.or] = [{ full_name: { [Op.like]: q } }, { phone: { [Op.like]: q } }];
    }
    const customers = await Customer.findAll({
      where,
      include: [
        {
          model: Order,
          as: 'orders',
          attributes: ['id', 'order_number', 'total_inr', 'order_status', 'created_at'],
        },
      ],
      order: [['last_order_at', 'DESC'], ['created_at', 'DESC']],
    });
    res.json({ customers });
  } catch (err) {
    next(err);
  }
});

router.get('/customers/export.csv', async (_req, res, next) => {
  try {
    const customers = await Customer.findAll({ order: [['total_spent_inr', 'DESC']] });
    const headers = ['ID', 'Name', 'Phone', 'Email', 'Address', 'City', 'State', 'Pincode', 'Total Orders', 'Total Spent (INR)', 'Last Order Date'];
    const rows = customers.map((c) => [
      c.id,
      c.full_name,
      c.phone,
      c.email || '',
      c.address,
      c.city,
      c.state,
      c.pincode,
      c.total_orders,
      c.total_spent_inr,
      c.last_order_at ? new Date(c.last_order_at).toISOString() : '',
    ]);
    const csv = toCsvString(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="customers-report.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// 8. Coupons Management
router.get('/coupons', async (_req, res, next) => {
  try {
    const coupons = await Coupon.findAll({ order: [['created_at', 'DESC']] });
    res.json({ coupons });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/coupons',
  [
    body('code').trim().isLength({ min: 2, max: 50 }),
    body('discount_type').isIn(['percentage', 'fixed']),
    body('discount_value').isFloat({ min: 1 }),
    handleValidation,
  ],
  async (req, res, next) => {
    try {
      const code = String(req.body.code).trim().toUpperCase();
      const exists = await Coupon.findOne({ where: { code }, paranoid: false });
      if (exists) return res.status(409).json({ message: 'Coupon code already exists.' });

      const coupon = await Coupon.create({
        code,
        description: req.body.description || null,
        discount_type: req.body.discount_type,
        discount_value: Number(req.body.discount_value),
        min_order_inr: Number(req.body.min_order_inr || 0),
        max_discount_inr: req.body.max_discount_inr ? Number(req.body.max_discount_inr) : null,
        usage_limit: req.body.usage_limit ? Number(req.body.usage_limit) : null,
        expires_at: req.body.expires_at ? new Date(req.body.expires_at) : null,
        is_active: req.body.is_active !== false,
      });
      return res.status(201).json({ coupon });
    } catch (err) {
      return next(err);
    }
  }
);

router.put('/coupons/:id', async (req, res, next) => {
  try {
    const coupon = await Coupon.findByPk(req.params.id);
    if (!coupon) return res.status(404).json({ message: 'Coupon not found.' });
    await coupon.update({
      description: req.body.description ?? coupon.description,
      discount_type: req.body.discount_type ?? coupon.discount_type,
      discount_value: req.body.discount_value ?? coupon.discount_value,
      min_order_inr: req.body.min_order_inr ?? coupon.min_order_inr,
      max_discount_inr: req.body.max_discount_inr ?? coupon.max_discount_inr,
      usage_limit: req.body.usage_limit ?? coupon.usage_limit,
      expires_at: req.body.expires_at !== undefined ? (req.body.expires_at ? new Date(req.body.expires_at) : null) : coupon.expires_at,
      is_active: req.body.is_active ?? coupon.is_active,
    });
    return res.json({ coupon });
  } catch (err) {
    return next(err);
  }
});

router.delete('/coupons/:id', async (req, res, next) => {
  try {
    await Coupon.destroy({ where: { id: req.params.id } });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// 9. Admin Payment Transactions, Failed Payments & Refunds
router.get('/payments', async (req, res, next) => {
  try {
    const where = {};
    if (req.query.status && req.query.status !== 'all') where.status = req.query.status;
    if (req.query.method && req.query.method !== 'all') where.method = req.query.method;

    const payments = await Payment.findAll({
      where,
      include: [
        {
          model: Order,
          as: 'order',
          attributes: ['id', 'order_number', 'customer_name', 'customer_phone', 'order_status', 'total_inr', 'payment_method', 'upi_utr'],
        },
      ],
      order: [['created_at', 'DESC']],
    });
    res.json({ payments });
  } catch (err) {
    next(err);
  }
});

router.post('/payments/:id/refund', async (req, res, next) => {
  const tx = await sequelize.transaction();
  try {
    const payment = await Payment.findByPk(req.params.id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!payment) {
      await tx.rollback();
      return res.status(404).json({ message: 'Payment record not found.' });
    }
    if (payment.status !== 'Paid') {
      await tx.rollback();
      return res.status(400).json({ message: 'Only Paid transactions can be refunded.' });
    }

    const order = await Order.findByPk(payment.order_id, { transaction: tx, lock: tx.LOCK.UPDATE });
    const settings = await BusinessSetting.findOne({ transaction: tx });
    const refundAmount = Number(req.body.amount_inr || payment.amount_inr);
    const reasonNote = String(req.body.note || 'Refund issued by admin').slice(0, 300);

    let refundId = req.body.refund_id || `MANUAL-REF-${Date.now()}`;
    if (payment.gateway_name === 'razorpay' && payment.gateway_payment_id) {
      const rzp = resolveRazorpayCredentials(settings);
      if (rzp.configured) {
        const rzpRefund = await refundRazorpayPayment({
          keyId: rzp.keyId,
          keySecret: rzp.keySecret,
          paymentId: payment.gateway_payment_id,
          amountInr: refundAmount,
        });
        refundId = rzpRefund.id;
      }
    }

    await payment.update(
      {
        status: 'Refunded',
        refund_id: refundId,
        refunded_amount_inr: refundAmount,
        refunded_at: new Date(),
        notes: reasonNote,
      },
      { transaction: tx }
    );

    if (order) {
      const prevStatus = order.order_status;
      await order.update(
        {
          payment_status: 'Refunded',
          order_status: 'Refunded',
          refunded_amount_inr: refundAmount,
        },
        { transaction: tx }
      );
      await OrderStatusHistory.create(
        {
          order_id: order.id,
          previous_status: prevStatus,
          new_status: 'Refunded',
          updated_by_admin_id: req.admin.id,
          updated_by_name: req.admin.name,
          note: `Refund of ₹${refundAmount} processed (Ref: ${refundId}). ${reasonNote}`,
        },
        { transaction: tx }
      );
    }

    await tx.commit();
    return res.json({ payment, refund_id: refundId });
  } catch (err) {
    await tx.rollback();
    return next(err);
  }
});

// 10. Business Settings Management
router.get('/settings', async (_req, res, next) => {
  try {
    let settings = await BusinessSetting.findOne();
    if (!settings) settings = await BusinessSetting.create({});
    const plain = settings.toJSON();
    const hasSecret = Boolean(plain.razorpay_key_secret || resolveRazorpayCredentials(plain).configured);
    delete plain.razorpay_key_secret;
    res.json({ settings: { ...plain, has_razorpay_secret: hasSecret } });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', async (req, res, next) => {
  try {
    let settings = await BusinessSetting.findOne();
    if (!settings) settings = await BusinessSetting.create({});
    const allowedFields = [
      'business_name',
      'tagline',
      'logo_url',
      'banner_url',
      'phone',
      'whatsapp_number',
      'upi_id',
      'upi_payee_name',
      'online_payment_enabled',
      'cod_enabled',
      'upi_qr_enabled',
      'payment_gateway',
      'razorpay_key_id',
      'email',
      'instagram_url',
      'youtube_url',
      'facebook_url',
      'shipping_mode',
      'shipping_percentage',
      'default_shipping_inr',
      'free_shipping_threshold_inr',
      'currency_code',
      'currency_symbol',
      'tax_rate_percent',
      'announcement_text',
      'return_policy',
      'refund_policy',
      'privacy_policy',
      'terms_conditions',
    ];
    const updates = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (req.body.razorpay_key_secret && String(req.body.razorpay_key_secret).trim()) {
      updates.razorpay_key_secret = String(req.body.razorpay_key_secret).trim();
    }
    await settings.update(updates);
    const plain = settings.toJSON();
    const hasSecret = Boolean(plain.razorpay_key_secret || resolveRazorpayCredentials(plain).configured);
    delete plain.razorpay_key_secret;
    res.json({ settings: { ...plain, has_razorpay_secret: hasSecret } });
  } catch (err) {
    next(err);
  }
});

// 10. Reports & Exports (CSV & PDF)
router.get('/reports/export', async (req, res, next) => {
  try {
    const { type = 'orders', format = 'csv', startDate, endDate } = req.query;
    const dateRange = buildDateFilter(startDate, endDate);
    const orderWhere = dateRange ? { created_at: dateRange } : {};

    let title = 'Report';
    let headers = [];
    let rows = [];
    let filename = `${type}-report.${format}`;

    if (type === 'orders') {
      title = "Vati's Crochet Corner - Orders Report";
      headers = ['Order #', 'Date', 'Customer', 'Phone', 'City', 'Subtotal', 'Shipping', 'Discount', 'Total', 'Payment', 'Status'];
      const orders = await Order.findAll({ where: orderWhere, order: [['created_at', 'DESC']] });
      rows = orders.map((o) => [
        o.order_number,
        new Date(o.created_at).toLocaleDateString('en-IN'),
        o.customer_name,
        o.customer_phone,
        o.city,
        o.subtotal_inr,
        o.delivery_charge_inr,
        o.discount_inr,
        o.total_inr,
        `${o.payment_method} (${o.payment_status})`,
        o.order_status,
      ]);
    } else if (type === 'customers') {
      title = "Vati's Crochet Corner - Customers Report";
      headers = ['Name', 'Phone', 'Email', 'City', 'State', 'Pincode', 'Orders', 'Total Spent (INR)'];
      const customers = await Customer.findAll({ order: [['total_spent_inr', 'DESC']] });
      rows = customers.map((c) => [
        c.full_name,
        c.phone,
        c.email || '-',
        c.city,
        c.state,
        c.pincode,
        c.total_orders,
        c.total_spent_inr,
      ]);
    } else if (type === 'inventory') {
      title = "Vati's Crochet Corner - Inventory Report";
      headers = ['SKU', 'Product', 'Category', 'MRP', 'Price', 'Stock', 'Low Threshold', 'Status'];
      const prods = await Product.findAll({ include: [{ model: Category, as: 'category' }], order: [['stock_quantity', 'ASC']] });
      rows = prods.map((p) => [
        p.sku,
        p.name,
        p.category?.name || '-',
        p.mrp_inr || '-',
        p.price_inr,
        p.stock_quantity,
        p.low_stock_threshold,
        p.status,
      ]);
    } else if (type === 'product_performance') {
      title = "Vati's Crochet Corner - Product Performance Report";
      headers = ['SKU', 'Product Name', 'Units Sold', 'Gross Revenue (INR)'];
      const items = await OrderItem.findAll({
        include: [{ model: Order, as: 'order', required: true, where: { ...orderWhere, order_status: { [Op.ne]: 'Cancelled' } } }],
      });
      const map = new Map();
      for (const it of items) {
        const k = it.product_sku || it.product_name;
        const cur = map.get(k) || [it.product_sku, it.product_name, 0, 0];
        cur[2] += Number(it.quantity);
        cur[3] = Number((cur[3] + Number(it.line_total_inr)).toFixed(2));
        map.set(k, cur);
      }
      rows = Array.from(map.values()).sort((a, b) => b[2] - a[2]);
    } else {
      // daily_sales | monthly_sales | yearly_sales
      const sliceLen = type === 'yearly_sales' ? 4 : type === 'monthly_sales' ? 7 : 10;
      title = `Vati's Crochet Corner - ${type.replace('_', ' ').toUpperCase()}`;
      headers = ['Period', 'Orders Count', 'Gross Total (INR)', 'Discounts (INR)', 'Refunds (INR)', 'Net Revenue (INR)'];
      const orders = await Order.findAll({
        where: { ...orderWhere, order_status: { [Op.ne]: 'Cancelled' } },
        order: [['created_at', 'ASC']],
      });
      const buckets = new Map();
      for (const o of orders) {
        const period = new Date(o.created_at).toISOString().slice(0, sliceLen);
        const cur = buckets.get(period) || { count: 0, gross: 0, disc: 0, ref: 0, net: 0 };
        const refundVal = o.order_status === 'Refunded' || o.payment_status === 'Refunded'
          ? Number(o.refunded_amount_inr || o.total_inr)
          : Number(o.refunded_amount_inr || 0);
        cur.count += 1;
        cur.gross += Number(o.total_inr) + Number(o.discount_inr);
        cur.disc += Number(o.discount_inr);
        cur.ref += refundVal;
        cur.net += Math.max(0, Number(o.total_inr) - refundVal);
        buckets.set(period, cur);
      }
      rows = Array.from(buckets.entries()).map(([p, v]) => [
        p,
        v.count,
        v.gross.toFixed(2),
        v.disc.toFixed(2),
        v.ref.toFixed(2),
        v.net.toFixed(2),
      ]);
    }

    if (format === 'pdf') {
      return streamReportPdf(res, title, headers, rows, filename);
    }

    const csv = toCsvString(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  } catch (err) {
    return next(err);
  }
});

// 11. Customer Enquiries & Testimonials
router.get('/messages', async (_req, res, next) => {
  try {
    const messages = await CustomerMessage.findAll({ order: [['created_at', 'DESC']] });
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

router.put('/messages/:id/status', async (req, res, next) => {
  try {
    const msg = await CustomerMessage.findByPk(req.params.id);
    if (!msg) return res.status(404).json({ message: 'Message not found.' });
    if (['new', 'read', 'replied'].includes(req.body.status)) {
      await msg.update({ status: req.body.status });
    }
    return res.json({ message: msg });
  } catch (err) {
    return next(err);
  }
});

router.get('/testimonials', async (_req, res, next) => {
  try {
    const testimonials = await Testimonial.findAll({ order: [['created_at', 'DESC']] });
    res.json({ testimonials });
  } catch (err) {
    next(err);
  }
});

router.post('/testimonials', async (req, res, next) => {
  try {
    const item = await Testimonial.create({
      customer_name: req.body.customer_name,
      city: req.body.city || null,
      product_purchased: req.body.product_purchased || null,
      rating: Number(req.body.rating || 5),
      quote: req.body.quote,
      is_approved: req.body.is_approved !== false,
    });
    res.status(201).json({ testimonial: item });
  } catch (err) {
    next(err);
  }
});

router.put('/testimonials/:id', async (req, res, next) => {
  try {
    const item = await Testimonial.findByPk(req.params.id);
    if (!item) return res.status(404).json({ message: 'Testimonial not found.' });
    await item.update({
      is_approved: req.body.is_approved ?? item.is_approved,
      quote: req.body.quote ?? item.quote,
      rating: req.body.rating ?? item.rating,
    });
    return res.json({ testimonial: item });
  } catch (err) {
    return next(err);
  }
});

router.delete('/testimonials/:id', async (req, res, next) => {
  try {
    await Testimonial.destroy({ where: { id: req.params.id } });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
