import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Admin = sequelize.define(
  'Admin',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    email: { type: DataTypes.STRING(160), allowNull: false, unique: true },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    role: { type: DataTypes.ENUM('super_admin', 'editor'), allowNull: false, defaultValue: 'super_admin' },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    last_login_at: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'admins' }
);

export const Customer = sequelize.define(
  'Customer',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    full_name: { type: DataTypes.STRING(120), allowNull: false },
    phone: { type: DataTypes.STRING(20), allowNull: false, unique: true },
    email: { type: DataTypes.STRING(160), allowNull: true },
    address: { type: DataTypes.TEXT, allowNull: false },
    city: { type: DataTypes.STRING(100), allowNull: false },
    state: { type: DataTypes.STRING(100), allowNull: false },
    pincode: { type: DataTypes.STRING(12), allowNull: false },
    landmark: { type: DataTypes.STRING(200), allowNull: true },
    total_orders: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    total_spent_inr: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    last_order_at: { type: DataTypes.DATE, allowNull: true },
  },
  { tableName: 'customers', paranoid: true }
);

export const Category = sequelize.define(
  'Category',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    slug: { type: DataTypes.STRING(140), allowNull: false, unique: true },
    description: { type: DataTypes.TEXT, allowNull: true },
    image_url: { type: DataTypes.STRING(500), allowNull: true },
    display_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  { tableName: 'categories', paranoid: true }
);

export const Product = sequelize.define(
  'Product',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    category_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    sku: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(180), allowNull: false },
    slug: { type: DataTypes.STRING(200), allowNull: false, unique: true },
    short_description: { type: DataTypes.STRING(320), allowNull: true },
    description: { type: DataTypes.TEXT, allowNull: false },
    mrp_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    price_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    compare_at_price_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    dimensions: { type: DataTypes.STRING(120), allowNull: true },
    size_label: { type: DataTypes.STRING(80), allowNull: true },
    weight_grams: { type: DataTypes.DECIMAL(8, 2), allowNull: true },
    primary_color: { type: DataTypes.STRING(80), allowNull: true },
    material: { type: DataTypes.STRING(200), allowNull: true, defaultValue: '100% Soft Acrylic / Cotton Yarn' },
    care_instructions: {
      type: DataTypes.STRING(300),
      allowNull: true,
      defaultValue: 'Gentle hand wash in cold water; dry flat in shade.',
    },
    stock_quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    low_stock_threshold: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
    status: {
      type: DataTypes.ENUM('published', 'draft', 'disabled'),
      allowNull: false,
      defaultValue: 'published',
    },
    is_available: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    is_featured: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    is_best_seller: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    is_new_arrival: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    allow_customization: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    meta_title: { type: DataTypes.STRING(200), allowNull: true },
    meta_description: { type: DataTypes.STRING(320), allowNull: true },
    meta_keywords: { type: DataTypes.STRING(500), allowNull: true },
  },
  { tableName: 'products', paranoid: true }
);

export const ProductImage = sequelize.define(
  'ProductImage',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    variant_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    image_url: { type: DataTypes.STRING(500), allowNull: false },
    public_id: { type: DataTypes.STRING(255), allowNull: true },
    alt_text: { type: DataTypes.STRING(255), allowNull: true },
    display_style: {
      type: DataTypes.ENUM('white-bg', 'lavender-bg', 'lifestyle', 'closeup'),
      allowNull: false,
      defaultValue: 'lavender-bg',
    },
    is_primary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    sort_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { tableName: 'product_images' }
);

export const ProductVariant = sequelize.define(
  'ProductVariant',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    color_name: { type: DataTypes.STRING(80), allowNull: false },
    color_hex: { type: DataTypes.STRING(16), allowNull: false, defaultValue: '#B69AD8' },
    size_label: { type: DataTypes.STRING(60), allowNull: true },
    price_override_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    image_url: { type: DataTypes.STRING(500), allowNull: true },
    stock_quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
    is_available: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  { tableName: 'product_variants' }
);
