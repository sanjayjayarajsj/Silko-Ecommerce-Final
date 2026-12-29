import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, throwError } from 'rxjs';
import { Address } from './address.model';
import { USER_API_URL } from '../../core/config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../../core/models/api-response';

interface AddressDto {
  id: number;
  fullName: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  isDefault: boolean;
}

@Injectable({ providedIn: 'root' })
export class AddressService {
  private http = inject(HttpClient);
  private readonly url = `${USER_API_URL}/address`;

  getAddresses(): Observable<Address[]> {
    return this.http.get<ApiResponse<AddressDto[]>>(this.url).pipe(
      map(requireData),
      map(items => items.map(item => ({
        id: item.id, fullName: item.fullName, phone: item.phone,
        address: item.addressLine, city: item.city, state: item.state,
        pincode: item.pinCode, country: item.country, isDefault: item.isDefault
      })))
    );
  }

  saveAddress(address: Address, id?: number | string): Observable<void> {
    if (!address.state?.trim() || !address.phone?.trim()) {
      return throwError(() => new Error('State and phone are required.'));
    }
    // Owner, country and default status are decided by UserService.
    const body = { fullName: address.fullName.trim(), phone: address.phone.trim(),
      addressLine: address.address.trim(), city: address.city.trim(),
      state: address.state.trim(), pinCode: address.pincode.trim() };
    const call = id === undefined
      ? this.http.post<ApiResponse<unknown>>(this.url, body)
      : this.http.put<ApiResponse<unknown>>(`${this.url}/${id}`, body);
    return call.pipe(map(response => { requireSuccess(response); }));
  }

  removeAddress(id: string | number): Observable<void> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${id}`)
      .pipe(map(response => { requireSuccess(response); }));
  }

  setDefaultAddress(id: string | number): Observable<void> {
    return this.http.put<ApiResponse<unknown>>(`${this.url}/${id}/default`, null)
      .pipe(map(response => { requireSuccess(response); }));
  }
}
