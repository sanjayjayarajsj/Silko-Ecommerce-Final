import { HttpErrorResponse } from '@angular/common/http';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: string[] | null;
}

// Preserve the server's error message on both HTTP errors and unsuccessful envelopes.
export function requireSuccess<T>(response: ApiResponse<T>): ApiResponse<T> {
  if (!response.success) {
    throw new Error(response.message || 'Request failed.');
  }
  return response;
}

export function requireData<T>(response: ApiResponse<T>): T {
  requireSuccess(response);
  if (response.data === null || response.data === undefined) {
    throw new Error('The server did not return the expected data.');
  }
  return response.data;
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'Cannot reach the server. Please try again.';
    if (error.status === 429) return 'Too many requests. Please wait and try again.';
    const details = error.error;
    if (Array.isArray(details?.errors) && details.errors.length) {
      return details.errors.join(' ');
    }
    return details?.message || (error.status === 401
      ? 'Invalid credentials or session expired.' : 'Request failed. Please try again.');
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}
