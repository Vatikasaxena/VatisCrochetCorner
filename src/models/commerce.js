import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Return Requested',
  'Returned',
  'Refunded',
];

export const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Refunded'];

export const CartItem = sequelize.define(
  'CartItem',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    session_id: { type: DataTypes.STRING(120), allowNull: false },
    product_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    variant_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    selected_color: { type: DataTypes.STRING(80), allowNull: true },
    quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
    custom_note: { type: DataTypes.STRING(400), allowNull: true },
  },
  { tableName: 'cart_items' }
);

export const Order = sequelize.define(
  'Order',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    order_number: { type: DataTypes.STRING(40), allowNull: false, unique: true },
    customer_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    customer_name: { type: DataTypes.STRING(120), allowNull: false },
    customer_email: { type: DataTypes.STRING(160), allowNull: true },
    customer_phone: { type: DataTypes.STRING(20), allowNull: false },
    shipping_address: { type: DataTypes.TEXT, allowNull: false },
    city: { type: DataTypes.STRING(100), allowNull: false },
    state: { type: DataTypes.STRING(100), allowNull: false },
    pincode: { type: DataTypes.STRING(12), allowNull: false },
    landmark: { type: DataTypes.STRING(200), allowNull: true },
    subtotal_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    delivery_charge_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    discount_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    tax_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    total_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    refunded_amount_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    coupon_code: { type: DataTypes.STRING(50), allowNull: true },
    order_channel: { type: DataTypes.ENUM('website', 'whatsapp'), allowNull: false, defaultValue: 'website' },
    payment_method: {
      type: DataTypes.ENUM('razorpay', 'upi', 'cod', 'manual_upi', 'whatsapp_pay', 'online_optional'),
      allowNull: false,
      defaultValue: 'razorpay',
    },
    upi_utr: { type: DataTypes.STRING(120), allowNull: true },
    payment_status: {
      type: DataTypes.ENUM(...PAYMENT_STATUSES),
      allowNull: false,
      defaultValue: 'Pending',
    },
    order_status: {
      type: DataTypes.ENUM(...ORDER_STATUSES),
      allowNull: false,
      defaultValue: 'Pending',
    },
    stock_deducted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    stock_restored: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    customer_notes: { type: DataTypes.TEXT, allowNull: true },
  },
  { tableName: 'orders', paranoid: true }
);

export const OrderItem = sequelize.define(
  'OrderItem',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    product_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    product_name: { type: DataTypes.STRING(180), allowNull: false },
    product_sku: { type: DataTypes.STRING(64), allowNull: false },
    product_image_url: { type: DataTypes.STRING(500), allowNull: true },
    selected_color: { type: DataTypes.STRING(80), allowNull: true },
    quantity: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
    mrp_at_purchase_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    unit_price_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    line_total_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    custom_note: { type: DataTypes.STRING(400), allowNull: true },
  },
  { tableName: 'order_items' }
);

export const OrderStatusHistory = sequelize.define(
  'OrderStatusHistory',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    previous_status: { type: DataTypes.STRING(40), allowNull: true },
    new_status: { type: DataTypes.STRING(40), allowNull: false },
    updated_by_admin_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    updated_by_name: { type: DataTypes.STRING(120), allowNull: false, defaultValue: 'System' },
    note: { type: DataTypes.STRING(400), allowNull: true },
  },
  { tableName: 'order_status_history' }
);

export const Payment = sequelize.define(
  'Payment',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    order_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
    method: {
      type: DataTypes.ENUM('razorpay', 'upi', 'cod', 'manual_upi', 'whatsapp_pay', 'online_optional'),
      allowNull: false,
      defaultValue: 'razorpay',
    },
    gateway_name: { type: DataTypes.STRING(40), allowNull: true },
    gateway_order_id: { type: DataTypes.STRING(160), allowNull: true },
    gateway_payment_id: { type: DataTypes.STRING(160), allowNull: true },
    gateway_signature: { type: DataTypes.STRING(255), allowNull: true },
    amount_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    status: { type: DataTypes.ENUM(...PAYMENT_STATUSES), allowNull: false, defaultValue: 'Pending' },
    transaction_reference: { type: DataTypes.STRING(160), allowNull: true },
    failure_reason: { type: DataTypes.STRING(400), allowNull: true },
    refund_id: { type: DataTypes.STRING(160), allowNull: true },
    refunded_amount_inr: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    refunded_at: { type: DataTypes.DATE, allowNull: true },
    verified_by_admin_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    verified_at: { type: DataTypes.DATE, allowNull: true },
    notes: { type: DataTypes.STRING(320), allowNull: true },
  },
  { tableName: 'payments' }
);

export const CustomerMessage = sequelize.define(
  'CustomerMessage',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    email: { type: DataTypes.STRING(160), allowNull: false },
    phone: { type: DataTypes.STRING(20), allowNull: true },
    subject: { type: DataTypes.STRING(180), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    inquiry_type: {
      type: DataTypes.ENUM('general', 'custom_order', 'bulk_gift', 'order_support'),
      allowNull: false,
      defaultValue: 'general',
    },
    status: { type: DataTypes.ENUM('new', 'read', 'replied'), allowNull: false, defaultValue: 'new' },
  },
  { tableName: 'customer_messages' }
);

export const Testimonial = sequelize.define(
  'Testimonial',
  {
    id: { type: DataTypes.INTEGER.UNSIGNED, autoIncrement: true, primaryKey: true },
    customer_name: { type: DataTypes.STRING(120), allowNull: false },
    city: { type: DataTypes.STRING(100), allowNull: true },
    product_purchased: { type: DataTypes.STRING(160), allowNull: true },
    rating: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false, defaultValue: 5 },
    quote: { type: DataTypes.TEXT, allowNull: false },
    is_approved: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  { tableName: 'testimonials' }
);
