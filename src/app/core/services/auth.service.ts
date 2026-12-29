import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { User } from '../../features/auth/user.model';
import {
  Observable, map, BehaviorSubject, of, catchError, throwError,
  tap, shareReplay, finalize, defer, switchMap
} from 'rxjs';
import { API_URL, USER_API_URL } from '../config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../models/api-response';
import { AuthResponse } from '../models/auth-response';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private readonly authUrl = `${USER_API_URL}/auth`;
  private readonly sessionKey = 'silko.session.v1';
  private session: AuthResponse | null = this.readSession();
  private version = 0;
  private refreshRequest$: Observable<string> | null = null;
  private loggedIn$ = new BehaviorSubject<boolean>(!!this.session);
  readonly isLoggedIn$ = this.loggedIn$.asObservable();

  private validSession(value: AuthResponse | null): value is AuthResponse {
    return !!value && Number.isInteger(value.id) && value.id > 0 &&
      (value.role === 'User' || value.role === 'Admin') &&
      typeof value.accessToken === 'string' && !!value.accessToken &&
      typeof value.refreshToken === 'string' && !!value.refreshToken;
  }

  private readSession(): AuthResponse | null {
    if (typeof window === 'undefined') return null;
    try {
      for (const key of ['isLoggedIn', 'userId', 'role', 'token']) localStorage.removeItem(key);
      const value = JSON.parse(sessionStorage.getItem(this.sessionKey) || 'null') as AuthResponse | null;
      return this.validSession(value) ? value : null;
    } catch {
      return null;
    }
  }

  private saveSession(value: AuthResponse): void {
    if (!this.validSession(value)) throw new Error('Invalid authentication response.');
    // Both rotating tokens are stored together. This storage is tab-scoped.
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(this.sessionKey, JSON.stringify(value));
    }
    this.session = value;
    this.loggedIn$.next(true);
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
    return this.http.post<ApiResponse<AuthResponse>>(`${this.authUrl}/login`,
      { email, password }).pipe(
      map(requireData),
      tap(value => {
        this.version++;
        this.refreshRequest$ = null;
        this.saveSession(value);
      })
    );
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

      const request$: Observable<string> = this.http.post<ApiResponse<AuthResponse>>(`${this.authUrl}/refresh`,
        { refreshToken: current.refreshToken }).pipe(
        map(requireData),
        map(value => {
          if (version !== this.version) {
            // A logout or new login happened during refresh. Never restore that session.
            this.revoke(value.refreshToken);
            throw new Error('Session changed.');
          }
          if (value.id !== current.id) throw new Error('Authentication identity changed.');
          this.saveSession(value);
          return value.accessToken;
        }),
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
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(this.sessionKey);
      for (const key of ['isLoggedIn', 'userId', 'role', 'token']) {
        localStorage.removeItem(key); // discard older JSON Server sessions
      }
    }
    this.loggedIn$.next(false);
  }

  private revoke(refreshToken: string): void {
    this.http.post<ApiResponse<unknown>>(`${this.authUrl}/logout`, { refreshToken })
      .subscribe({ error: () => { /* local logout still succeeds if offline */ } });
  }

  logout(): void {
    const refreshToken = this.session?.refreshToken;
    this.clearSession();
    if (refreshToken) this.revoke(refreshToken);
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
