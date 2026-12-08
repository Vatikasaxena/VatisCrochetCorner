import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const InventoryTransaction = sequelize.define(
  'InventoryTransaction',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    change_amount: { type: DataTypes.INTEGER, allowNull: false },
    previous_stock: { type: DataTypes.INTEGER, allowNull: false },
    new_stock: { type: DataTypes.INTEGER, allowNull: false },
    reason: {
      type: DataTypes.ENUM(
        'initial_stock',
        'order_placed',
        'order_cancelled',
        'return_restock',
        'manual_adjustment'
      ),
      allowNull: false,
    },
    note: { type: DataTypes.STRING(300), allowNull: true },
    admin_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
  },
  { tableName: 'inventory_transactions' }
);

export const Coupon = sequelize.define(
  'Coupon',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    code: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    description: { type: DataTypes.STRING(250), allowNull: true },
    discount_type: {
      type: DataTypes.ENUM('percentage', 'fixed'),
      allowNull: false,
      defaultValue: 'percentage',
    },
    discount_value: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    min_order_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    max_discount_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    usage_limit: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    used_count: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  { tableName: 'coupons', paranoid: true }
);

export const CouponUsage = sequelize.define(
  'CouponUsage',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    coupon_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    customer_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    discount_applied_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  },
  { tableName: 'coupon_usage' }
);

export const ShippingDetail = sequelize.define(
  'ShippingDetail',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, unique: true },
    courier_name: { type: DataTypes.STRING(120), allowNull: true },
    tracking_number: { type: DataTypes.STRING(120), allowNull: true },
    tracking_url: { type: DataTypes.STRING(500), allowNull: true },
    shipping_status: { type: DataTypes.STRING(80), allowNull: false, defaultValue: 'Pending Dispatch' },
    shipped_at: { type: DataTypes.DATE, allowNull: true },
    delivered_at: { type: DataTypes.DATE, allowNull: true },
    notes: { type: DataTypes.STRING(320), allowNull: true },
  },
  { tableName: 'shipping_details' }
);

export const BusinessSetting = sequelize.define(
  'BusinessSetting',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    business_name: { type: DataTypes.STRING(160), allowNull: false, defaultValue: "Vati's Crochet Corner" },
    tagline: {
      type: DataTypes.STRING(240),
      allowNull: false,
      defaultValue: 'Handmade With Love, Crafted With Care.',
    },
    logo_url: { type: DataTypes.STRING(500), allowNull: true },
    banner_url: { type: DataTypes.STRING(500), allowNull: true },
    phone: { type: DataTypes.STRING(25), allowNull: false, defaultValue: '9310917731' },
    whatsapp_number: { type: DataTypes.STRING(25), allowNull: false, defaultValue: '919310917731' },
    upi_id: { type: DataTypes.STRING(120), allowNull: false, defaultValue: '7983312467@ybl' },
    upi_payee_name: { type: DataTypes.STRING(160), allowNull: false, defaultValue: "Vati's Crochet Corner" },
    online_payment_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    cod_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    upi_qr_enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    payment_gateway: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'razorpay' },
    razorpay_key_id: { type: DataTypes.STRING(160), allowNull: true },
    razorpay_key_secret: { type: DataTypes.STRING(255), allowNull: true },
    email: { type: DataTypes.STRING(160), allowNull: false, defaultValue: 'saxenavati@gmail.com' },
    instagram_url: { type: DataTypes.STRING(500), allowNull: true },
    youtube_url: { type: DataTypes.STRING(500), allowNull: true },
    facebook_url: { type: DataTypes.STRING(500), allowNull: true },
    shipping_mode: {
      type: DataTypes.ENUM('free', 'percentage', 'flat'),
      allowNull: false,
      defaultValue: 'free',
    },
    shipping_percentage: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 10 },
    default_shipping_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    free_shipping_threshold_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 799 },
    currency_code: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'INR' },
    currency_symbol: { type: DataTypes.STRING(8), allowNull: false, defaultValue: '₹' },
    tax_rate_percent: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
    announcement_text: {
      type: DataTypes.STRING(320),
      allowNull: true,
      defaultValue: 'Handmade With Love, Crafted With Care — FREE Shipping on All Orders!',
    },
    return_policy: { type: DataTypes.TEXT, allowNull: true },
    refund_policy: { type: DataTypes.TEXT, allowNull: true },
    privacy_policy: { type: DataTypes.TEXT, allowNull: true },
    terms_conditions: { type: DataTypes.TEXT, allowNull: true },
    next_order_sequence: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false, defaultValue: 1 },
  },
  { tableName: 'business_settings' }
);

export const WhatsappNotification = sequelize.define(
  'WhatsappNotification',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    recipient_phone: { type: DataTypes.STRING(25), allowNull: false },
    channel: {
      type: DataTypes.ENUM('cloud_api', 'click_to_chat_fallback'),
      allowNull: false,
      defaultValue: 'click_to_chat_fallback',
    },
    delivery_status: {
      type: DataTypes.ENUM('sent', 'failed', 'fallback_link_only'),
      allowNull: false,
      defaultValue: 'fallback_link_only',
    },
    message_body: { type: DataTypes.TEXT, allowNull: false },
    provider_message_id: { type: DataTypes.STRING(160), allowNull: true },
    error_message: { type: DataTypes.STRING(500), allowNull: true },
  },
  { tableName: 'whatsapp_notifications' }
);
