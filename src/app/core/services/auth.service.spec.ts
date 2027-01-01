import { PLATFORM_ID, provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, HttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { AuthService, AUTH_BROWSER_LOCKS } from './auth.service';
import { ToastService } from './toast.service';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { API_URL, USER_API_URL } from '../config/api.config';
import { AuthResponse } from '../models/auth-response';

describe('Day 11 authentication', () => {
  let service: AuthService;
  let http: HttpClient;
  let backend: HttpTestingController;
  const authUrl = `${USER_API_URL}/auth`;
  const profileUrl = `${USER_API_URL}/profile`;
  const user: AuthResponse = {
    id: 1, name: 'Example', email: 'test@example.invalid', role: 'User',
    accessToken: 'access-1'
  };
  const rotated = { ...user, accessToken: 'access-2' };
  const envelope = (data: unknown) => ({ success: true, message: 'OK', data, errors: null });

  beforeEach(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('silko.session.v1');
      localStorage.removeItem('silko.logoutPending.v2');
    }
    TestBed.configureTestingModule({
      providers: [
        provideExperimentalZonelessChangeDetection(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: AUTH_BROWSER_LOCKS, useValue: false },
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(), provideRouter([]), provideMockStore(),
        { provide: ToastService, useValue: { show: jasmine.createSpy('show') } }
      ]
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    backend.verify();
    TestBed.resetTestingModule();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('silko.session.v1');
      localStorage.removeItem('silko.logoutPending.v2');
    }
  });

  function login(value = user): void {
    service.login(value.email, 'examplePassword').subscribe();
    const req = backend.expectOne(authUrl + '/browser/login');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.has('Authorization')).toBeFalse();
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.headers.get('X-Silko-Browser')).toBe('1');
    req.flush(envelope(value));
  }

  it('uses the backend OTP and password-reset contracts', () => {
    const email = user.email;
    const password = 'examplePassword';
    service.register('Example', email, password).subscribe();
    const registration = backend.expectOne(authUrl + '/register');
    expect(registration.request.body).toEqual({ name: 'Example', email, password });
    registration.flush(envelope(null));
    service.verifyOtp(email, '001234').subscribe();
    const verify = backend.expectOne(authUrl + '/verify-otp');
    expect(verify.request.body).toEqual({ email, otp: '001234' });
    verify.flush(envelope(null));
    service.resendOtp(email).subscribe();
    const resend = backend.expectOne(authUrl + '/resend-otp');
    expect(resend.request.body).toEqual({ email });
    resend.flush(envelope(null));
    service.forgotPassword(email).subscribe();
    const forgot = backend.expectOne(authUrl + '/forgot-password');
    expect(forgot.request.body).toEqual({ email });
    forgot.flush(envelope(null));
    service.resetPassword(email, '000001', password).subscribe();
    const reset = backend.expectOne(authUrl + '/reset-password');
    expect(reset.request.body).toEqual({ email, otp: '000001', newPassword: password });
    reset.flush(envelope(null));
    expect(service.isLoggedIn()).toBeFalse();
  });

  it('clears a session when the refresh token is rejected', () => {
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    login();
    http.get(profileUrl).subscribe({ error: () => {} });
    backend.expectOne(profileUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(authUrl + '/browser/refresh').flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(service.isLoggedIn()).toBeFalse();
    if (typeof window !== 'undefined') expect(sessionStorage.getItem('silko.session.v1')).toBeNull();
  });

  it('does not restore a session after a logout during refresh', () => {
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    login();
    http.get(profileUrl).subscribe({ error: () => {} });
    backend.expectOne(profileUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    const refresh = backend.expectOne(authUrl + '/browser/refresh');
    service.logout();
    backend.expectNone(authUrl + '/browser/logout');
    refresh.flush(envelope(rotated));
    const logout = backend.expectOne(authUrl + '/browser/logout');
    expect(logout.request.body).toEqual({});
    logout.flush(envelope(null));
    expect(service.isLoggedIn()).toBeFalse();
  });

  it('keeps real login response in memory and normalizes the admin role', () => {
    login({ ...user, role: 'Admin' });
    expect(service.isAdmin()).toBeTrue();
    expect(service.getRole()).toBe('admin');
    expect(service.getUserId()).toBe(1);
  });

  it('uses one refresh for concurrent 401s and replays both GETs', () => {
    login();
    http.get(profileUrl).subscribe();
    http.get(profileUrl).subscribe();
    const requests = backend.match(profileUrl);
    expect(requests.length).toBe(2);
    requests.forEach(req => {
      expect(req.request.headers.get('Authorization')).toBe('Bearer access-1');
      req.flush(null, { status: 401, statusText: 'Unauthorized' });
    });
    const refresh = backend.expectOne(authUrl + '/browser/refresh');
    expect(refresh.request.body).toEqual({});
    expect(refresh.request.withCredentials).toBeTrue();
    expect(refresh.request.headers.has('Authorization')).toBeFalse();
    refresh.flush(envelope(rotated));

    const replays = backend.match(profileUrl);
    expect(replays.length).toBe(2);
    replays.forEach(req => {
      expect(req.request.headers.get('Authorization')).toBe('Bearer access-2');
      req.flush(envelope({}));
    });
    service.logout();
    const logout = backend.expectOne(authUrl + '/browser/logout');
    expect(logout.request.body).toEqual({});
    expect(logout.request.withCredentials).toBeTrue();
    expect(service.isLoggedIn()).toBeFalse();
    logout.flush(envelope(null));
  });

  it('refreshes but does not replay a failed protected mutation', () => {
    login();
    let failed = false;
    http.put(profileUrl, { name: 'Changed' }).subscribe({ error: () => failed = true });
    backend.expectOne(profileUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(authUrl + '/browser/refresh').flush(envelope(rotated));
    backend.expectNone(profileUrl);
    expect(service.getAccessToken()).toBe('access-2');
    expect(failed).toBeTrue();
  });

  it('does not refresh on forbidden role access', () => {
    login();
    const url = USER_API_URL + '/admin/dashboard';
    http.get(url).subscribe({ error: () => {} });
    backend.expectOne(url).flush(null, { status: 403, statusText: 'Forbidden' });
    backend.expectNone(authUrl + '/browser/refresh');
    expect(service.isLoggedIn()).toBeTrue();
  });

  it('restores the session from the cookie before first navigation', () => {
    expect(service.isLoggedIn()).toBeFalse();
    service.restoreSession().subscribe();
    const request = backend.expectOne(authUrl + '/browser/refresh');
    expect(request.request.body).toEqual({});
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get('X-Silko-Browser')).toBe('1');
    request.flush(envelope(user));
    expect(service.isLoggedIn()).toBeTrue();
    expect(service.getAccessToken()).toBe('access-1');
    service.restoreSession().subscribe();
    backend.expectNone(authUrl + '/browser/refresh');
  });

  it('allows anonymous startup when no refresh cookie exists', () => {
    service.restoreSession().subscribe();
    backend.expectOne(authUrl + '/browser/refresh').flush(null,
      { status: 401, statusText: 'Unauthorized' });
    expect(service.isLoggedIn()).toBeFalse();
  });

  it('does not persist credentials even if an unexpected token field arrives', () => {
    login({ ...user, refreshToken: 'should-not-be-saved' } as AuthResponse);
    expect(service.getAccessToken()).toBe('access-1');
    if (typeof window !== 'undefined') {
      expect(sessionStorage.getItem('silko.session.v1')).toBeNull();
      expect(localStorage.getItem('token')).toBeNull();
    }
  });

  it('blocks old mock routes without sending a token', () => {
    login();
    http.get(API_URL + '/users').subscribe({ error: error => expect(error.status).toBe(501) });
    backend.expectNone(API_URL + '/users');
  });

  it('never attaches a gateway token to an external origin', () => {
    login();
    const url = 'https://example.invalid/resource';
    http.get(url).subscribe();
    const request = backend.expectOne(url);
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({});
  });
});
