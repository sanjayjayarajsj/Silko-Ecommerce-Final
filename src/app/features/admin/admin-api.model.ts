import { CheckoutPaymentMethod, CustomerOrderItem, CustomerOrderStatus, CustomerPaymentStatus } from '../checkout/customer-order.model';
export interface AdminPage<T> { items: T[]; totalCount: number; page: number; pageSize: number; }
export interface CustomerDto { id: number; name: string; email: string; active: boolean; isEmailVerified: boolean; }
export interface CustomerQuery { search?: string; active?: boolean; page?: number; pageSize?: number; }
export interface UserDashboard { totalCustomers: number; activeCustomers: number; blockedCustomers: number; verifiedCustomers: number; }
export interface ProductDashboard {
  summary: { totalProducts: number; totalCategories: number; outOfStockProducts: number; lowStockProducts: number; totalStock: number; };
  lowStockItems: { productId: number; name: string; brand: string; stock: number; }[];
}
export interface OrderDashboard {
  summary: { totalOrders: number; grossCollectedAmount: number; refundedAmount: number; netCollectedAmount: number; outstandingCodAmount: number; };
  ordersByStatus: { status: string; total: number; }[];
  recentOrders: { id: number; totalAmount: number; status: string; paymentMethod: string; paymentStatus: string; createdAt: string; }[];
  topProducts: { productId: number; productName: string; totalQuantity: number; totalSales: number; }[];
}
export interface AdminCategory { id: number; name: string; }
export interface SaveProduct { name: string; brand: string; description: string; price: number; discountPrice: number | null; categoryId: number; isFeatured: boolean; }
export interface CreateProduct extends SaveProduct { stock: number; }
// Public catalog detail exposes the original and discounted prices separately.
export interface ProductEditorData { id: number; name: string; brand: string; description: string; price: number; discountPrice: number | null; category: string; isFeatured: boolean; stock: number; }
export interface AdminImage { id: number; imageUrl: string; isPrimary: boolean; }
export interface AdminSpecification { id: number; name: string; value: string; }
export interface InventoryDto { productId: number; name: string; brand: string; stock: number; isOutOfStock: boolean; }
export interface InventoryQuery { search?: string; maxStock?: number; page?: number; pageSize?: number; }
export interface AdjustStock { adjustmentId: string; quantity: number; reason: string; }
export interface InventoryAdjustment { adjustmentId: string; productId: number; adminId: number; quantityChanged: number; previousStock: number; newStock: number; reason: string; createdAt: string; }
export interface AdminOrder {
  id: number; userId: number; customerName: string; totalAmount: number; status: CustomerOrderStatus;
  paymentMethod: CheckoutPaymentMethod; paymentStatus: CustomerPaymentStatus; isBuyNow: boolean;
  createdAt: string; phone?: string | null; deliveryAddress?: string | null; items?: CustomerOrderItem[] | null;
}
export interface AdminOrderQuery { search?: string; status?: CustomerOrderStatus; paymentStatus?: CustomerPaymentStatus; paymentMethod?: CheckoutPaymentMethod; page?: number; pageSize?: number; }
export interface OrderLifecycle { orderId: number; status: CustomerOrderStatus; paymentStatus: CustomerPaymentStatus; returnReason: string | null; }
export const ADMIN_ORDER_STATUSES: CustomerOrderStatus[] = ['Pending','Confirmed','Shipped','Delivered','Cancelled','Failed','Cancelling','ReturnRequested','ReturnApproved','Returning','Returned'];
export const ADMIN_PAYMENT_STATUSES: CustomerPaymentStatus[] = ['Pending','Paid','Failed','Refunded'];
export function canAdminCancel(order: AdminOrder): boolean {
  return order.status === 'Cancelling' ||
    (order.paymentMethod === 'COD' && order.paymentStatus === 'Pending' && ['Pending','Confirmed'].includes(order.status)) ||
    (order.paymentMethod === 'Razorpay' && order.paymentStatus === 'Paid' && order.status === 'Confirmed');
}
export function canAdminShip(order: AdminOrder): boolean {
  return order.status === 'Confirmed' &&
    (order.paymentMethod === 'COD' ? order.paymentStatus === 'Pending' : order.paymentStatus === 'Paid');
}
export function canAdminDeliver(order: AdminOrder): boolean {
  return order.status === 'Shipped' &&
    (order.paymentMethod === 'COD' ? order.paymentStatus === 'Pending' : order.paymentStatus === 'Paid');
}
