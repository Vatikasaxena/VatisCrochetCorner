import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { getMysqlDialectOptions } from '../config/database.js';
import {
  sequelize,
  Admin,
  Category,
  BusinessSetting,
} from '../models/index.js';

const DEFAULT_CATEGORIES = [
  {
    name: 'Crochet Keychains',
    slug: 'crochet-keychains',
    description: 'Charming handmade crochet floral and miniature keychains crafted for bags, keys, and thoughtful gifting.',
    display_order: 1,
  },
  {
    name: 'Handmade Scrunchies',
    slug: 'handmade-scrunchies',
    description: 'Soft, hair-friendly crochet scrunchies with delicate ruffled edges in pastel lavender and everyday tones.',
    display_order: 2,
  },
  {
    name: 'Crochet Hair Accessories',
    slug: 'crochet-hair-accessories',
    description: 'Delicate handmade crochet hair clips, flower pins, and decorative hair accents crafted stitch by stitch.',
    display_order: 3,
  },
  {
    name: 'Rubber Bands / Hair Ties',
    slug: 'rubber-bands-hair-ties',
    description: 'Gentle crochet-wrapped floral rubber bands and hair ties designed to hold softly without pulling hair.',
    display_order: 4,
  },
  {
    name: 'Handmade Gifts',
    slug: 'handmade-gifts',
    description: 'Curated lavender crochet gift hampers and keepsake sets made with love for birthdays and celebrations.',
    display_order: 5,
  },
  {
    name: 'Custom Orders',
    slug: 'custom-orders',
    description: 'Bespoke handmade crochet pieces customised in your favourite yarn colours, flower patterns, and sizes.',
    display_order: 6,
  },
];

async function columnExists(conn, tableName, columnName) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [env.db.name, tableName, columnName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function tableExists(conn, tableName) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
    [env.db.name, tableName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function addColumnIfMissing(conn, tableName, columnName, definitionSql) {
  if (await tableExists(conn, tableName)) {
    const exists = await columnExists(conn, tableName, columnName);
    if (!exists) {
      await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definitionSql}`);
      console.log(`Added column ${tableName}.${columnName}`);
    }
  }
}

export async function runMigrations() {
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    ...getMysqlDialectOptions(),
  });

  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.db.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
  } catch (err) {
    console.warn(`Skipping CREATE DATABASE (${err.message}); connecting directly to ${env.db.name}.`);
  }
  await conn.query(`USE \`${env.db.name}\`;`);

  // Drop legacy users table / FK on cart_items or orders if migrating from prototype
  if (await tableExists(conn, 'cart_items')) {
    if (await columnExists(conn, 'cart_items', 'user_id')) {
      try {
        await conn.query(`ALTER TABLE \`cart_items\` DROP FOREIGN KEY \`fk_cart_user\`;`);
      } catch {}
      try {
        await conn.query(`ALTER TABLE \`cart_items\` DROP COLUMN \`user_id\`;`);
      } catch {}
    }
  }

  // Upgrade existing tables safely
  await addColumnIfMissing(conn, 'product_images', 'variant_id', 'INT UNSIGNED NULL');
  await addColumnIfMissing(conn, 'product_variants', 'image_url', 'VARCHAR(500) NULL');
  await addColumnIfMissing(conn, 'product_variants', 'price_override_inr', 'DECIMAL(10,2) NULL');
  await addColumnIfMissing(conn, 'products', 'meta_keywords', 'VARCHAR(500) NULL');
  await addColumnIfMissing(conn, 'admins', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1');
  await addColumnIfMissing(conn, 'categories', 'deleted_at', 'DATETIME NULL');
  await addColumnIfMissing(conn, 'business_settings', 'upi_id', "VARCHAR(120) NOT NULL DEFAULT '7983312467@ybl'");
  await addColumnIfMissing(conn, 'business_settings', 'upi_payee_name', "VARCHAR(160) NOT NULL DEFAULT 'Vati''s Crochet Corner'");
  await addColumnIfMissing(conn, 'business_settings', 'online_payment_enabled', 'TINYINT(1) NOT NULL DEFAULT 1');
  await addColumnIfMissing(conn, 'business_settings', 'cod_enabled', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColumnIfMissing(conn, 'business_settings', 'upi_qr_enabled', 'TINYINT(1) NOT NULL DEFAULT 1');
  await addColumnIfMissing(conn, 'business_settings', 'payment_gateway', "VARCHAR(40) NOT NULL DEFAULT 'razorpay'");
  await addColumnIfMissing(conn, 'business_settings', 'razorpay_key_id', 'VARCHAR(160) NULL');
  await addColumnIfMissing(conn, 'business_settings', 'razorpay_key_secret', 'VARCHAR(255) NULL');
  await addColumnIfMissing(conn, 'business_settings', 'shipping_mode', "ENUM('free','percentage','flat') NOT NULL DEFAULT 'free'");
  await addColumnIfMissing(conn, 'business_settings', 'shipping_percentage', 'DECIMAL(5,2) NOT NULL DEFAULT 10.00');

  await addColumnIfMissing(conn, 'orders', 'upi_utr', 'VARCHAR(120) NULL');
  await addColumnIfMissing(conn, 'payments', 'gateway_name', 'VARCHAR(40) NULL');
  await addColumnIfMissing(conn, 'payments', 'gateway_order_id', 'VARCHAR(160) NULL');
  await addColumnIfMissing(conn, 'payments', 'gateway_payment_id', 'VARCHAR(160) NULL');
  await addColumnIfMissing(conn, 'payments', 'gateway_signature', 'VARCHAR(255) NULL');
  await addColumnIfMissing(conn, 'payments', 'failure_reason', 'VARCHAR(400) NULL');
  await addColumnIfMissing(conn, 'payments', 'refund_id', 'VARCHAR(160) NULL');
  await addColumnIfMissing(conn, 'payments', 'refunded_amount_inr', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00');
  await addColumnIfMissing(conn, 'payments', 'refunded_at', 'DATETIME NULL');

  if (await tableExists(conn, 'orders')) {
    try {
      await conn.query("ALTER TABLE `orders` MODIFY COLUMN `payment_method` ENUM('razorpay','upi','cod','manual_upi','whatsapp_pay','online_optional') NOT NULL DEFAULT 'razorpay';");
    } catch {}
  }
  if (await tableExists(conn, 'payments')) {
    try {
      await conn.query("ALTER TABLE `payments` MODIFY COLUMN `method` ENUM('razorpay','upi','cod','manual_upi','whatsapp_pay','online_optional') NOT NULL DEFAULT 'razorpay';");
    } catch {}
  }

  if (await tableExists(conn, 'products')) {
    await addColumnIfMissing(conn, 'products', 'sku', "VARCHAR(64) NULL");
    await addColumnIfMissing(conn, 'products', 'mrp_inr', 'DECIMAL(10,2) NULL');
    await addColumnIfMissing(conn, 'products', 'weight_grams', 'DECIMAL(8,2) NULL');
    await addColumnIfMissing(conn, 'products', 'primary_color', 'VARCHAR(80) NULL');
    await addColumnIfMissing(conn, 'products', 'low_stock_threshold', 'INT NOT NULL DEFAULT 5');
    await addColumnIfMissing(conn, 'products', 'status', "ENUM('published','draft','disabled') NOT NULL DEFAULT 'published'");
    await addColumnIfMissing(conn, 'products', 'deleted_at', 'DATETIME NULL');

    // Backfill missing SKUs cleanly
    await conn.query(`UPDATE products SET sku = CONCAT('VCC-SKU-', LPAD(id, 4, '0')) WHERE sku IS NULL OR sku = '';`);
    try {
      await conn.query(`ALTER TABLE products MODIFY COLUMN sku VARCHAR(64) NOT NULL;`);
      await conn.query(`ALTER TABLE products ADD UNIQUE KEY uq_products_sku (sku);`);
    } catch {}
  }

  // Remove old prototype seeded dummy products that have 0 orders and 0 images if requested
  if (process.argv.includes('--clean-demo')) {
    await conn.query(`DELETE FROM products WHERE id NOT IN (SELECT DISTINCT product_id FROM order_items WHERE product_id IS NOT NULL);`);
    await conn.query(`DELETE FROM testimonials;`);
    console.log('Cleaned prototype demo products & testimonials.');
  }

  // Rebuild orders / order_items columns if migrating an empty or prototype orders table
  if (await tableExists(conn, 'orders')) {
    const hasCustomerId = await columnExists(conn, 'orders', 'customer_id');
    if (!hasCustomerId) {
      await conn.query(`SET FOREIGN_KEY_CHECKS = 0;`);
      await conn.query(`DROP TABLE IF EXISTS order_items;`);
      await conn.query(`DROP TABLE IF EXISTS orders;`);
      await conn.query(`SET FOREIGN_KEY_CHECKS = 1;`);
    }
  }

  await conn.end();

  // Synchronize all Sequelize models (creates all new tables)
  await sequelize.authenticate();
  await sequelize.sync();

  await seedProductionEssentials();
  console.log('Database migration completed successfully.');
}

export async function ensureVariantSchemaColumns() {
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
    ...getMysqlDialectOptions(),
  });
  try {
    await addColumnIfMissing(conn, 'product_images', 'variant_id', 'INT UNSIGNED NULL');
    await addColumnIfMissing(conn, 'product_variants', 'image_url', 'VARCHAR(500) NULL');
    await addColumnIfMissing(conn, 'product_variants', 'price_override_inr', 'DECIMAL(10,2) NULL');
    await addColumnIfMissing(conn, 'products', 'meta_keywords', 'VARCHAR(500) NULL');
  } finally {
    await conn.end();
  }
}

export async function seedProductionEssentials() {
  // Seed production essentials idempotently: Admin, BusinessSetting, Categories
  const adminCount = await Admin.count();
  if (adminCount === 0) {
    const normalizedEmail = String(env.admin.email || 'saxenavati@gmail.com')
      .trim()
      .toLowerCase();
    const password_hash = await bcrypt.hash(env.admin.password, env.security.bcryptSaltRounds);
    await Admin.create({
      name: env.admin.name,
      email: normalizedEmail,
      password_hash,
      role: 'super_admin',
      is_active: true,
    });
    console.log(`Initial admin created: ${normalizedEmail}`);
  }

  const settingCount = await BusinessSetting.count();
  if (settingCount === 0) {
    await BusinessSetting.create({
      business_name: "Vati's Crochet Corner",
      tagline: 'Handmade With Love, Crafted With Care.',
      phone: '9310917731',
      whatsapp_number: env.store.whatsappNumber,
      upi_id: env.store.upiId,
      upi_payee_name: env.store.upiPayeeName,
      email: 'saxenavati@gmail.com',
      instagram_url: 'https://www.instagram.com/glamour_grind2707?gwpx=MWExZjRwYW52aHprMw==',
      youtube_url: 'https://youtube.com/@glamour_grind27?si=XInKNRpY9C2XR4uW',
      facebook_url: 'https://www.facebook.com/share/19u4G4rmYz/',
      default_shipping_inr: env.store.defaultDeliveryChargeInr,
      free_shipping_threshold_inr: env.store.freeDeliveryThresholdInr,
      currency_code: 'INR',
      currency_symbol: '₹',
      tax_rate_percent: 0,
      announcement_text: 'Handmade With Love, Crafted With Care — FREE Shipping on All Orders!',
      return_policy:
        'Because every piece is handmade to order, returns are accepted within 5 days of delivery only for damaged or wrong items with an unboxing video.',
      refund_policy:
        'Approved refunds are processed within 5–7 business days back to the original payment method or via UPI.',
      privacy_policy:
        'Customer contact and delivery details are used solely to process and deliver your handmade crochet orders and share order tracking updates.',
      terms_conditions:
        'All products are 100% handmade; slight variations in stitch tension or colour tone make each piece uniquely crafted.',
      next_order_sequence: 1,
    });
    console.log('Initialized default business_settings.');
  }

  if ((await Category.count()) === 0) {
    for (const cat of DEFAULT_CATEGORIES) {
      await Category.findOrCreate({
        where: { slug: cat.slug },
        defaults: cat,
      });
    }
    console.log('Initialized default store categories.');
  }
}

const isDirectRun = process.argv[1]?.endsWith('migrate.js');
if (isDirectRun) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
