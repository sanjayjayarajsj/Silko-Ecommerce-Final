import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { EMPTY, expand, map, filter, mergeMap, take, defaultIfEmpty, switchMap } from 'rxjs';
import { USER_API_URL, PRODUCT_API_URL, ORDER_API_URL } from '../../core/config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../../core/models/api-response';
import { ReviewPage } from '../products/review.service';
import {
  AdminPage, CustomerDto, CustomerQuery, UserDashboard, ProductDashboard, OrderDashboard, SaveProduct, CreateProduct,
  ProductEditorData, AdminImage, AdminSpecification, InventoryDto, InventoryQuery, AdjustStock, InventoryAdjustment,
  AdminOrder, AdminOrderQuery, OrderLifecycle
} from './admin-api.model';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private http = inject(HttpClient);
  private user = USER_API_URL + '/admin';
  private product = PRODUCT_API_URL + '/admin';
  private order = ORDER_API_URL + '/admin';
  private params(query: object): HttpParams {
    let p = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') p = p.set(key, String(value));
    }
    return p;
  }
  userDashboard() { return this.http.get<ApiResponse<UserDashboard>>(this.user + '/dashboard').pipe(map(requireData)); }
  productDashboard(lowStockThreshold = 5) {
    return this.http.get<ApiResponse<ProductDashboard>>(this.product + '/dashboard', { params: this.params({ lowStockThreshold }) }).pipe(map(requireData));
  }
  orderDashboard() { return this.http.get<ApiResponse<OrderDashboard>>(this.order + '/dashboard').pipe(map(requireData)); }
  customers(query: CustomerQuery = {}) {
    return this.http.get<ApiResponse<AdminPage<CustomerDto>>>(this.user + '/customers', { params: this.params(query) }).pipe(map(requireData));
  }
  // No GET customer-by-ID endpoint exists. Find the requested ID from the authorized paged list.
  customer(id: number) {
    return this.customers({ page: 1, pageSize: 10 }).pipe(
      expand(p => p.items.length && p.page * p.pageSize < p.totalCount && !p.items.some(c => c.id === id)
        ? this.customers({ page: p.page + 1, pageSize: p.pageSize }) : EMPTY),
      mergeMap(p => p.items), filter(c => c.id === id), take(1), defaultIfEmpty(null)
    );
  }
  setCustomerActive(id: number, active: boolean) {
    return this.http.patch<ApiResponse<CustomerDto>>(`${this.user}/customers/${id}/${active ? 'unblock' : 'block'}`, null).pipe(map(requireData));
  }
  createCategory(name: string) { return this.http.post<ApiResponse<number>>(this.product + '/categories', { name }).pipe(map(requireData)); }
  updateCategory(id: number, name: string) { return this.http.put<ApiResponse<unknown>>(`${this.product}/categories/${id}`, { name }).pipe(map(requireSuccess)); }
  deleteCategory(id: number) { return this.http.delete<ApiResponse<unknown>>(`${this.product}/categories/${id}`).pipe(map(requireSuccess)); }
  productDetails(id: number) {
    return this.http.get<ApiResponse<ProductEditorData>>(`${PRODUCT_API_URL}/product/${id}`).pipe(map(requireData));
  }
  createProduct(body: CreateProduct) { return this.http.post<ApiResponse<number>>(this.product + '/products', body).pipe(map(requireData)); }
  updateProduct(id: number, body: SaveProduct) { return this.http.put<ApiResponse<unknown>>(`${this.product}/products/${id}`, body).pipe(map(requireSuccess)); }
  deleteProduct(id: number) { return this.http.delete<ApiResponse<unknown>>(`${this.product}/products/${id}`).pipe(map(requireSuccess)); }
  images(id: number) { return this.http.get<ApiResponse<AdminImage[]>>(`${this.product}/products/${id}/images`).pipe(map(requireData)); }
  addImage(id: number, imageUrl: string, isPrimary: boolean) {
    return this.http.post<ApiResponse<number>>(`${this.product}/products/${id}/images`, { imageUrl, isPrimary }).pipe(map(requireData));
  }
  setPrimaryImage(id: number, imageId: number) {
    return this.http.put<ApiResponse<unknown>>(`${this.product}/products/${id}/images/${imageId}/primary`, null).pipe(map(requireSuccess));
  }
  deleteImage(id: number, imageId: number) {
    return this.http.delete<ApiResponse<unknown>>(`${this.product}/products/${id}/images/${imageId}`).pipe(map(requireSuccess));
  }
  specifications(id: number) { return this.http.get<ApiResponse<AdminSpecification[]>>(`${this.product}/products/${id}/specifications`).pipe(map(requireData)); }
  addSpecification(id: number, name: string, value: string) {
    return this.http.post<ApiResponse<number>>(`${this.product}/products/${id}/specifications`, { name, value }).pipe(map(requireData));
  }
  updateSpecification(id: number, specificationId: number, name: string, value: string) {
    return this.http.put<ApiResponse<unknown>>(`${this.product}/products/${id}/specifications/${specificationId}`, { name, value }).pipe(map(requireSuccess));
  }
  deleteSpecification(id: number, specificationId: number) {
    return this.http.delete<ApiResponse<unknown>>(`${this.product}/products/${id}/specifications/${specificationId}`).pipe(map(requireSuccess));
  }
  inventory(query: InventoryQuery = {}) {
    return this.http.get<ApiResponse<AdminPage<InventoryDto>>>(this.product + '/inventory', { params: this.params(query) }).pipe(map(requireData));
  }
  adjustStock(id: number, body: AdjustStock) {
    return this.http.post<ApiResponse<InventoryAdjustment>>(`${this.product}/inventory/${id}/adjust`, body).pipe(map(requireData));
  }
  inventoryHistory(id: number) {
    return this.http.get<ApiResponse<InventoryAdjustment[]>>(`${this.product}/inventory/${id}/history`).pipe(map(requireData));
  }
  reviews(productId: number, page = 1, pageSize = 10) {
    return this.http.get<ApiResponse<ReviewPage>>(`${this.product}/reviews/product/${productId}`, { params: this.params({ page, pageSize }) }).pipe(map(requireData));
  }
  setReviewHidden(id: number, hidden: boolean) {
    return this.http.patch<ApiResponse<boolean>>(`${this.product}/reviews/${id}/visibility`, { hidden }).pipe(map(requireSuccess));
  }
  orders(query: AdminOrderQuery = {}) {
    return this.http.get<ApiResponse<AdminPage<AdminOrder>>>(this.order + '/orders', { params: this.params(query) }).pipe(map(requireData));
  }
  orderDetails(id: number) { return this.http.get<ApiResponse<AdminOrder>>(`${this.order}/orders/${id}`).pipe(map(requireData)); }
  shipOrder(id: number) { return this.http.patch<ApiResponse<AdminOrder>>(`${this.order}/orders/${id}/ship`, null).pipe(map(requireData)); }
  deliverOrder(id: number, cashCollected: boolean) {
    return this.http.patch<ApiResponse<AdminOrder>>(`${this.order}/orders/${id}/deliver`, { cashCollected }).pipe(map(requireData));
  }
  private lifecycle(id: number, action: string, body: object | null = null) {
    return this.http.patch<ApiResponse<OrderLifecycle>>(`${this.order}/orders/${id}/${action}`, body)
      .pipe(map(requireData), switchMap(() => this.orderDetails(id)));
  }
  cancelOrder(id: number) { return this.lifecycle(id, 'cancel'); }
  approveReturn(id: number) { return this.lifecycle(id, 'return/approve'); }
  rejectReturn(id: number) { return this.lifecycle(id, 'return/reject'); }
  receiveReturn(id: number, restockable: boolean, cashRefunded: boolean) {
    return this.lifecycle(id, 'return/receive', { restockable, cashRefunded });
  }
}
