// Customer-facing contracts mirror OrderService's DTOs. The legacy admin
// model stays separate until its own integration step.
export type CheckoutPaymentMethod = 'COD' | 'Razorpay';
export type CustomerOrderStatus = 'Pending' | 'Confirmed' | 'Shipped' | 'Delivered'
  | 'Cancelled' | 'Failed' | 'Cancelling' | 'ReturnRequested' | 'ReturnApproved'
  | 'Returning' | 'Returned';
export type CustomerPaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded';

export interface CheckoutRequest {
  checkoutId: string;
  addressId: number;
  expectedTotal: number;
  paymentMethod: CheckoutPaymentMethod;
  buyNowProductId?: number;
  buyNowQuantity?: number;
}
export interface CustomerOrderItem {
  productId: number;
  productName: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  totalPrice: number;
}
export interface CustomerOrder {
  id: number;
  checkoutId: string;
  totalAmount: number;
  status: CustomerOrderStatus;
  paymentMethod: CheckoutPaymentMethod;
  isBuyNow: boolean;
  paymentStatus: CustomerPaymentStatus;
  createdAt: string;
  deliveryAddress: string;
  items: CustomerOrderItem[];
  razorpayOrderId: string | null;
  amountInPaise: number | null;
  currency: string | null;
}
export interface VerifyPaymentRequest {
  orderId: number;
  razorpayPaymentId: string;
  razorpaySignature: string;
}
export function isConfirmedOrder(order: CustomerOrder): boolean {
  return ['Confirmed', 'Shipped', 'Delivered'].includes(order.status) &&
    (order.paymentMethod === 'Razorpay' ? order.paymentStatus === 'Paid'
      : order.paymentMethod === 'COD' && ['Pending', 'Paid'].includes(order.paymentStatus));
}
export function canCancelCustomerOrder(order: CustomerOrder): boolean {
  return (order.status === 'Cancelling') ||
    (order.paymentMethod === 'COD' && order.paymentStatus === 'Pending' &&
      ['Pending', 'Confirmed'].includes(order.status)) ||
    (order.paymentMethod === 'Razorpay' && order.paymentStatus === 'Paid' && order.status === 'Confirmed');
}
export function canReturnCustomerOrder(order: CustomerOrder): boolean {
  return order.status === 'Delivered' && order.paymentStatus === 'Paid';
}
export function canReconcileCustomerOrder(order: CustomerOrder): boolean {
  return order.paymentMethod === 'Razorpay' && order.status === 'Pending' && order.paymentStatus === 'Pending';
}
