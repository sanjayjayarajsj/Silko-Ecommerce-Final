import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, switchMap } from 'rxjs';
import { ORDER_API_URL } from '../../core/config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../../core/models/api-response';
import { CheckoutRequest, CustomerOrder, VerifyPaymentRequest } from './customer-order.model';

@Injectable({ providedIn: 'root' })
export class CustomerOrderService {
  private http = inject(HttpClient);
  private url = ORDER_API_URL;
  checkout(request: CheckoutRequest) {
    return this.http.post<ApiResponse<CustomerOrder>>(`${this.url}/order/checkout`, request).pipe(map(requireData));
  }
  getOrders() {
    return this.http.get<ApiResponse<CustomerOrder[]>>(`${this.url}/order`).pipe(map(requireData));
  }
  getOrder(id: number) {
    return this.http.get<ApiResponse<CustomerOrder>>(`${this.url}/order/${id}`).pipe(map(requireData));
  }
  verifyPayment(request: VerifyPaymentRequest) {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/payment/verify`, request)
      .pipe(map(requireSuccess), switchMap(() => this.getOrder(request.orderId)));
  }
  reconcile(id: number) {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/payment/${id}/reconcile`, null)
      .pipe(map(requireSuccess), switchMap(() => this.getOrder(id)));
  }
  cancel(id: number) {
    return this.http.patch<ApiResponse<unknown>>(`${this.url}/order-lifecycle/${id}/cancel`, null)
      .pipe(map(requireSuccess), switchMap(() => this.getOrder(id)));
  }
  requestReturn(id: number, reason: string) {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/order-lifecycle/${id}/return`, { reason })
      .pipe(map(requireSuccess), switchMap(() => this.getOrder(id)));
  }
}
