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
  downloadInvoice(id: number) {
  return this.http.get(
    `${this.url}/order/${id}/invoice`,
    { responseType: 'blob' }
  ).pipe(
    map(pdf => {
      if (!pdf.size || pdf.type !== 'application/pdf') {
        throw new Error('Invalid invoice response.');
      }

      return pdf;
    })
  );
}

saveInvoice(pdf: Blob, orderId: number): void {
  const url = URL.createObjectURL(pdf);

  const link = document.createElement('a');

  link.href = url;
  link.download =
    `SILKO-INV-${String(orderId).padStart(6, '0')}.pdf`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
}
