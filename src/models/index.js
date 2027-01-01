import { sequelize } from '../config/database.js';
import {
  Admin,
  Customer,
  Category,
  Product,
  ProductImage,
  ProductVariant,
} from './catalog.js';
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  CartItem,
  Order,
  OrderItem,
  OrderStatusHistory,
  Payment,
  CustomerMessage,
  Testimonial,
} from './commerce.js';
import {
  InventoryTransaction,
  Coupon,
  CouponUsage,
  ShippingDetail,
  BusinessSetting,
  WhatsappNotification,
} from './operations.js';

// Catalog Associations
Category.hasMany(Product, { foreignKey: 'category_id', as: 'products' });
Product.belongsTo(Category, { foreignKey: 'category_id', as: 'category' });

Product.hasMany(ProductImage, { foreignKey: 'product_id', as: 'images', onDelete: 'CASCADE' });
ProductImage.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

Product.hasMany(ProductVariant, { foreignKey: 'product_id', as: 'variants', onDelete: 'CASCADE' });
ProductVariant.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

ProductVariant.hasMany(ProductImage, { foreignKey: 'variant_id', as: 'images', onDelete: 'SET NULL' });
ProductImage.belongsTo(ProductVariant, { foreignKey: 'variant_id', as: 'variant' });

// Cart Associations (Guest session-based)
CartItem.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });
CartItem.belongsTo(ProductVariant, { foreignKey: 'variant_id', as: 'variant' });

// Customer & Order Associations
Customer.hasMany(Order, { foreignKey: 'customer_id', as: 'orders' });
Order.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

Order.hasMany(OrderItem, { foreignKey: 'order_id', as: 'items', onDelete: 'CASCADE' });
OrderItem.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
OrderItem.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });

Order.hasMany(OrderStatusHistory, { foreignKey: 'order_id', as: 'timeline', onDelete: 'CASCADE' });
OrderStatusHistory.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
OrderStatusHistory.belongsTo(Admin, { foreignKey: 'updated_by_admin_id', as: 'admin' });

Order.hasMany(Payment, { foreignKey: 'order_id', as: 'payments', onDelete: 'CASCADE' });
Payment.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

Order.hasOne(ShippingDetail, { foreignKey: 'order_id', as: 'shipping', onDelete: 'CASCADE' });
ShippingDetail.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

Order.hasMany(WhatsappNotification, { foreignKey: 'order_id', as: 'whatsappLogs', onDelete: 'CASCADE' });
WhatsappNotification.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

// Inventory & Coupons
Product.hasMany(InventoryTransaction, { foreignKey: 'product_id', as: 'inventoryLogs' });
InventoryTransaction.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });
InventoryTransaction.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
InventoryTransaction.belongsTo(Admin, { foreignKey: 'admin_id', as: 'admin' });

Coupon.hasMany(CouponUsage, { foreignKey: 'coupon_id', as: 'usages' });
CouponUsage.belongsTo(Coupon, { foreignKey: 'coupon_id', as: 'coupon' });
CouponUsage.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
CouponUsage.belongsTo(Customer, { foreignKey: 'customer_id', as: 'customer' });

export {
  sequelize,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  Admin,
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
  WhatsappNotification,
  CustomerMessage,
  Testimonial,
};
