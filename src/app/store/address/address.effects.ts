import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { EMPTY, catchError, concatMap, filter, map, of, switchMap, takeUntil, tap, throwError } from 'rxjs';
import { AddressService } from '../../features/address/address.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { apiErrorMessage } from '../../core/models/api-response';
import { MAX_ADDRESSES } from './address.state';
import { loadAddresses, loadAddressesSuccess, addAddress, editAddress, removeAddress, setDefaultAddress,
  addressMutationSuccess, addressMutationConfirmed, addressFailure, clearAddresses } from './address.actions';

@Injectable()
export class AddressEffects {
  private auth = inject(AuthService);
  private actions$ = inject(Actions);
  private service = inject(AddressService);
  private toast = inject(ToastService);

  request$ = createEffect(() => this.actions$.pipe(
    ofType(loadAddresses, addAddress, editAddress, removeAddress, setDefaultAddress),
    map(action => ({ action, version: this.auth.getSessionVersion(), userId: this.auth.getUserId() })),
    concatMap(({ action, version, userId }) => {
      if (version !== this.auth.getSessionVersion()) return EMPTY;
      if (!userId || this.auth.getRole() !== 'user') return of(addressFailure({ error: 'Please log in as a customer.' }));
      const stillCurrent = () => version === this.auth.getSessionVersion();
      const read = () => this.service.getAddresses();
      let result$ = read;
      let mutationApplied = false;
      const markApplied = () => { mutationApplied = true; };
      let operation: 'add' | 'edit' | 'remove' | 'default' | undefined;
      if (action.type === addAddress.type) {
        operation = 'add';
        result$ = () => read().pipe(switchMap(addresses => {
          if (!stillCurrent()) return EMPTY;
          if (addresses.length >= MAX_ADDRESSES) return throwError(() => new Error('You have reached the saved address limit.'));
          return this.service.saveAddress(action.address).pipe(tap(markApplied), switchMap(read));
        }));
      } else if (action.type === editAddress.type) {
        operation = 'edit';
        result$ = () => this.service.saveAddress(action.address, action.id).pipe(tap(markApplied), switchMap(read));
      } else if (action.type === removeAddress.type) {
        operation = 'remove';
        result$ = () => this.service.removeAddress(action.id).pipe(tap(markApplied), switchMap(read));
      } else if (action.type === setDefaultAddress.type) {
        operation = 'default';
        result$ = () => this.service.setDefaultAddress(action.id).pipe(tap(markApplied), switchMap(read));
      }
      return result$().pipe(
        takeUntil(this.actions$.pipe(ofType(clearAddresses))),
        filter(stillCurrent),
        tap(() => {
          if (operation) this.toast.show(({ add: 'Address saved', edit: 'Address updated', remove: 'Address removed', default: 'Default address updated' })[operation]);
        }),
        map(addresses => operation ? addressMutationSuccess({ addresses, operation }) : loadAddressesSuccess({ addresses })),
        catchError(error => {
          if (!stillCurrent()) return EMPTY;
          if (operation && mutationApplied) {
            const text = 'Change saved, but addresses could not be refreshed. Use Retry to reload.';
            this.toast.show(text);
            return of(addressMutationConfirmed({ operation }), addressFailure({ error: text }));
          }
          const text = apiErrorMessage(error);
          this.toast.show(text);
          return of(addressFailure({ error: text }));
        })
      );
    })
  ));
}
