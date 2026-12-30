import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { EMPTY, catchError, switchMap, throwError } from 'rxjs';
import { API_URL, USER_API_URL, PRODUCT_API_URL, ORDER_API_URL } from '../config/api.config';
import { AuthService } from '../services/auth.service';
import { ToastService } from '../services/toast.service';
import { clearAddresses } from '../../store/address/address.actions';
import { clearCart } from '../../store/cart/cart.actions';
import { clearWishlist } from '../../store/wishlist/wishlist.actions';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(`${API_URL}/`)) return next(req);

  const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  const isPublicRead = req.method === 'GET' && (
    req.url === `${PRODUCT_API_URL}/category` ||
    req.url === `${PRODUCT_API_URL}/product` ||
    req.url.startsWith(`${PRODUCT_API_URL}/product/`) ||
    req.url.startsWith(`${PRODUCT_API_URL}/products/`) && req.url.endsWith('/reviews')
  );

  // SSR must not request private data. It has no browser token.
  if (!isBrowser) return isPublicRead ? next(req) : EMPTY;

  // During the staged migration, do not call the old JSON Server routes.
  if (![USER_API_URL, PRODUCT_API_URL, ORDER_API_URL].some(url => req.url.startsWith(url + '/'))) {
    return throwError(() => new HttpErrorResponse({
      status: 501, statusText: 'Integration pending', url: req.url,
      error: { message: 'This feature will be connected in the next integration step.' }
    }));
  }

  // Public authentication endpoints use credentials/OTP or an HttpOnly refresh cookie.
  // In particular, refresh must never invoke this interceptor recursively.
  if (req.url.startsWith(`${USER_API_URL}/auth/`) || isPublicRead) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);
  const toast = inject(ToastService);
  const store = inject(Store);
  const token = auth.getAccessToken();
  const version = auth.getSessionVersion();
  if (!token) return next(req);

  function redirectToLogin(): void {
    if (router.url === '/login') return;
    store.dispatch(clearCart());
    store.dispatch(clearWishlist());
    store.dispatch(clearAddresses());
    toast.show('Session expired. Please log in again.');
    void router.navigate(['/login']);
  }

  return next(req.clone({
    setHeaders: { Authorization: `Bearer ${token}` },
    transferCache: false
  })).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || version !== auth.getSessionVersion()) {
        return throwError(() => err);
      }
      return auth.refreshAccessToken(token, version).pipe(
        catchError(refreshError => {
          if (!auth.isLoggedIn()) redirectToLogin();
          return throwError(() => refreshError);
        }),
        switchMap(newToken => {
          // Automatically replay only safe reads. Mutations need an explicit user retry.
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            toast.show('Session refreshed. Please retry the action.');
            return throwError(() => err);
          }
          return next(req.clone({
            setHeaders: { Authorization: `Bearer ${newToken}` },
            transferCache: false
          })).pipe(catchError((retryError: HttpErrorResponse) => {
            if (retryError.status === 401 && version === auth.getSessionVersion() &&
                newToken === auth.getAccessToken()) {
              auth.logout();
              redirectToLogin();
            }
            return throwError(() => retryError);
          }));
        })
      );
    })
  );
};
