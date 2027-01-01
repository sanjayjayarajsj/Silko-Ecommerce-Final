import { DestroyRef, Injectable, InjectionToken, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { ToastService } from './toast.service';
import { HttpClient } from '@angular/common/http';
import { User } from '../../features/auth/user.model';
import {
  Observable, map, BehaviorSubject, of, catchError, throwError,
  tap, shareReplay, finalize, defer, switchMap, Subject, ReplaySubject, EMPTY,
  concatMap, firstValueFrom, from, timeout
} from 'rxjs';
import { API_URL, USER_API_URL } from '../config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../models/api-response';
import { AuthResponse } from '../models/auth-response';

// Tests can disable Web Locks while retaining the same per-tab queue.
export const AUTH_BROWSER_LOCKS = new InjectionToken<boolean>('AUTH_BROWSER_LOCKS', {
  providedIn: 'root', factory: () => true
});

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private readonly authUrl = `${USER_API_URL}/auth`;
  private readonly browserUrl = `${this.authUrl}/browser`;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private readonly useWebLocks = inject(AUTH_BROWSER_LOCKS);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly pendingKey = 'silko.logoutPending.v2';
  private readonly eventKey = 'silko.authEvent.v2';
  private session: AuthResponse | null = null;
  private version = 0;
  private restored = false;
  private refreshRequest$: Observable<string> | null = null;
  private loggedIn$ = new BehaviorSubject<boolean>(false);
  readonly isLoggedIn$ = this.loggedIn$.asObservable();
  private readonly authQueue = new Subject<() => Observable<unknown>>();
  private readonly browserOptions = {
    withCredentials: true,
    transferCache: false,
    headers: { 'X-Silko-Browser': '1' }
  };

  constructor() {
    // Always serialize cookie-changing requests in this tab, even if Web Locks
    // is unavailable. In supported browsers the lock also covers other tabs.
    const queueSubscription = this.authQueue.pipe(concatMap(work => work().pipe(catchError(() => EMPTY))))
      .subscribe();
    this.destroyRef.onDestroy(() => queueSubscription.unsubscribe());
    if (this.isBrowser && typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem('silko.session.v1');
        for (const key of ['isLoggedIn', 'userId', 'role', 'token']) localStorage.removeItem(key);
      } catch { /* storage may be blocked; never read stored tokens */ }
      const onStorage = (event: StorageEvent) => {
        if (event.key !== this.eventKey) return;
        const wasLoggedIn = this.isLoggedIn();
        this.clearSession();
        if (wasLoggedIn) void this.router.navigate(['/home']);
      };
      window.addEventListener('storage', onStorage);
      this.destroyRef.onDestroy(() => window.removeEventListener('storage', onStorage));
    }
  }

  private validSession(value: AuthResponse | null): value is AuthResponse {
    return !!value && Number.isInteger(value.id) && value.id > 0 &&
      (value.role === 'User' || value.role === 'Admin') &&
      typeof value.accessToken === 'string' && !!value.accessToken;
  }

  private saveSession(value: AuthResponse): void {
    if (!this.validSession(value)) throw new Error('Invalid authentication response.');
    // Deliberately keep only the access token and user information in memory.
    const { id, name, email, role, accessToken } = value;
    this.session = { id, name, email, role, accessToken };
    this.loggedIn$.next(true);
  }

  private setLogoutPending(pending: boolean): void {
    if (!this.isBrowser || typeof window === 'undefined') return;
    try {
      if (pending) localStorage.setItem(this.pendingKey, '1');
      else localStorage.removeItem(this.pendingKey);
    } catch { /* no token is stored; browser may block storage */ }
  }

  private hasPendingLogout(): boolean {
    if (!this.isBrowser || typeof window === 'undefined') return false;
    try { return localStorage.getItem(this.pendingKey) === '1'; }
    catch { return false; }
  }

  private notifyOtherTabs(): void {
    if (!this.isBrowser || typeof window === 'undefined') return;
    try { localStorage.setItem(this.eventKey, String(Date.now()) + ':' + Math.random()); }
    catch { /* notification only; no credentials are written */ }
  }

  private changeCookie<T>(operation: () => Observable<T>): Observable<T> {
    return defer(() => {
      const result = new ReplaySubject<T>(1);
      this.authQueue.next(() => {
        const work: Observable<T> = defer(() => {
          if (this.useWebLocks && this.isBrowser && typeof navigator !== 'undefined' &&
              navigator.locks && typeof navigator.locks.request === 'function') {
            return from(navigator.locks.request('silko.browser-auth.v2',
              () => firstValueFrom(defer(operation))) as Promise<T>);
          }
          return defer(operation);
        });
        return work.pipe(tap({
          next: value => result.next(value),
          error: error => result.error(error),
          complete: () => result.complete()
        }));
      });
      return result.asObservable();
    });
  }

  private browserPost<T>(path: string, body: unknown): Observable<T> {
    return this.http.post<ApiResponse<T>>(`${this.browserUrl}/${path}`, body,
      this.browserOptions).pipe(timeout(15000), map(requireData));
  }

  private serverLogout(): Observable<void> {
    return this.http.post<ApiResponse<unknown>>(`${this.browserUrl}/logout`, {},
      this.browserOptions).pipe(timeout(15000), map(response => {
        requireSuccess(response);
        this.setLogoutPending(false);
      }));
  }

  // Run once before the first browser route/guard and NgRx data load.
  restoreSession(): Observable<void> {
    if (!this.isBrowser || this.restored) return of(undefined);
    this.restored = true;
    const version = this.version;
    return this.changeCookie(() => {
      if (version !== this.version) return of(undefined);
      if (this.hasPendingLogout()) return this.serverLogout();
      return this.browserPost<AuthResponse>('refresh', {}).pipe(map(value => {
        if (version === this.version) this.saveSession(value);
      }));
    }).pipe(catchError(() => of(undefined)));
  }

  register(name: string, email: string, password: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.authUrl}/register`,
      { name, email, password }).pipe(map(requireSuccess));
  }

  verifyOtp(email: string, otp: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.authUrl}/verify-otp`,
      { email, otp }).pipe(map(requireSuccess));
  }

  resendOtp(email: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.authUrl}/resend-otp`,
      { email }).pipe(map(requireSuccess));
  }

  forgotPassword(email: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.authUrl}/forgot-password`,
      { email }).pipe(map(requireSuccess));
  }

  resetPassword(email: string, otp: string, newPassword: string): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.authUrl}/reset-password`,
      { email, otp, newPassword }).pipe(map(requireSuccess));
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return defer(() => {
      this.clearSession();
      const version = this.version;
      return this.changeCookie(() => {
        if (version !== this.version) return throwError(() => new Error('Session changed.'));
        return this.browserPost<AuthResponse>('login', { email, password }).pipe(
          tap(value => {
            if (version !== this.version) throw new Error('Session changed.');
            this.setLogoutPending(false);
            this.saveSession(value);
            this.notifyOtherTabs();
          })
        );
      });
    });
  }

  getAccessToken(): string | null {
    return this.session?.accessToken ?? null;
  }

  getSessionVersion(): number { return this.version; }

  // One refresh for simultaneous 401s. A late 401 for an older token
  // uses the already-rotated token instead of rotating again.
  refreshAccessToken(failedToken: string, version: number): Observable<string> {
    return defer(() => {
      const current = this.session;
      if (!current || version !== this.version) {
        return throwError(() => new Error('Session changed.'));
      }
      if (current.accessToken !== failedToken) return of(current.accessToken);
      if (this.refreshRequest$) return this.refreshRequest$;

      const request$: Observable<string> = this.changeCookie(() => {
        if (version !== this.version) return throwError(() => new Error('Session changed.'));
        return this.browserPost<AuthResponse>('refresh', {}).pipe(map(value => {
          if (version !== this.version) throw new Error('Session changed.');
          if (value.id !== current.id) throw new Error('Authentication identity changed.');
          this.saveSession(value);
          return value.accessToken;
        }));
      }).pipe(
        catchError(error => {
          if (version === this.version) this.clearSession();
          return throwError(() => error);
        }),
        finalize(() => {
          if (this.refreshRequest$ === request$) this.refreshRequest$ = null;
        }),
        // Keep a dispatched refresh alive even if a view is destroyed.
        shareReplay({ bufferSize: 1, refCount: false })
      );
      this.refreshRequest$ = request$;
      return request$;
    });
  }

  clearSession(): void {
    this.version++;
    this.refreshRequest$ = null;
    this.session = null;
    this.loggedIn$.next(false);
  }

  logout(): void {
    // Mark an unconfirmed logout before clearing memory. A reload must retry
    // revocation, not restore a cookie left behind by an offline request.
    this.setLogoutPending(true);
    this.clearSession();
    this.notifyOtherTabs();
    this.changeCookie(() => this.serverLogout()).subscribe({
      error: () => this.toast.show('Signed out locally. Server sign-out is pending; reconnect and reload to finish.')
    });
  }

  isLoggedIn(): boolean { return !!this.session; }
  getUserId(): number | null { return this.session?.id ?? null; }

  // Adapt backend role casing so existing guards and components still work.
  getRole(): 'user' | 'admin' | null {
    return this.session ? (this.session.role === 'Admin' ? 'admin' : 'user') : null;
  }

  isAdmin(): boolean { return this.getRole() === 'admin'; }

  getCurrentUser(): Observable<User | null> {
    if (!this.session) return of(null);
    return this.http.get<ApiResponse<Omit<User, 'role'> & { role: 'User' | 'Admin' }>>(
      `${USER_API_URL}/profile`).pipe(map(requireData), map(user => ({
        ...user, role: user.role === 'Admin' ? 'admin' : 'user'
      })));
  }

  // Legacy admin callers are retained until Day 14.
  // Unconverted routes are blocked by authInterceptor, not sent to JSON Server.
  private readonly url = `${API_URL}/users`;
  getAllUsers(): Observable<User[]> { return this.http.get<User[]>(this.url); }
  getUser(id: number): Observable<User> { return this.http.get<User>(`${this.url}/${id}`); }
  updateName(id: number, name: string): Observable<User> {
    // PUT takes the whole profile update DTO, so preserve the current picture.
    const version = this.getSessionVersion();
    return this.getCurrentUser().pipe(switchMap(user => {
      if (!user || user.id !== id || this.getSessionVersion() !== version) return throwError(() => new Error('Session changed.'));
      return this.http.put<ApiResponse<unknown>>(`${USER_API_URL}/profile`,
        { name, profilePicture: user.profilePicture ?? null }).pipe(
          map(requireSuccess), switchMap(() => this.getCurrentUser()),
          map(updated => { if (!updated) throw new Error('Session ended.'); return updated; })
        );
    }));
  }
  setUserActive(id: number, active: boolean): Observable<User> {
    return this.http.patch<User>(`${this.url}/${id}`, { active });
  }
  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.put<ApiResponse<unknown>>(`${USER_API_URL}/profile/change-password`,
      { currentPassword, newPassword }).pipe(map(response => { requireSuccess(response); }));
  }
}
