import { Component, DestroyRef, OnDestroy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { ApiResponse, apiErrorMessage } from '../../../core/models/api-response';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.css'
})
export class AuthComponent implements OnDestroy {
  private authService = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  readonly mode: 'login' | 'register' | 'verify' | 'forgot' =
    this.route.snapshot.data['mode'] ?? 'login';

  name = '';
  email = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirmPassword = false;
  errorMessage = '';
  step: 'form' | 'otp' = 'form';
  otpInput = '';
  otpError = '';
  secondsLeft = 0;
  submitting = false;
  sending = false;
  private timerId: ReturnType<typeof setInterval> | null = null;

  onNameInput(): void {
    this.name = this.name.replace(/[^A-Za-z ]/g, '');
  }

  togglePasswordVisibility(): void { this.showPassword = !this.showPassword; }
  toggleConfirmPasswordVisibility(): void { this.showConfirmPassword = !this.showConfirmPassword; }

  get passwordsMismatch(): boolean {
    return this.confirmPassword.length > 0 && this.password !== this.confirmPassword;
  }

  login(): void {
    if (this.submitting) return;
    this.submitting = true;
    this.errorMessage = '';
    this.authService.login(this.email.trim(), this.password).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting = false)
    ).subscribe({
      next: user => {
        this.toast.show('Login successful');
        this.password = '';
        // Day 12 will load cart, wishlist and addresses from the real API.
        void this.router.navigate([user.role === 'Admin' ? '/admin' : '/home'], { replaceUrl: true });
      },
      error: error => this.errorMessage = apiErrorMessage(error)
    });
  }

  register(): void {
    if (this.sending || this.password !== this.confirmPassword) return;
    this.sendCode(this.authService.register(this.name.trim(), this.email.trim(), this.password));
  }

  requestCode(): void {
    if (this.sending) return;
    const email = this.email.trim();
    this.sendCode(this.mode === 'forgot'
      ? this.authService.forgotPassword(email)
      : this.authService.resendOtp(email));
  }

  private sendCode(request: Observable<ApiResponse<unknown>>): void {
    this.sending = true;
    this.errorMessage = '';
    this.otpError = '';
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.sending = false)
    ).subscribe({
      next: response => {
        this.password = '';
        this.confirmPassword = '';
        this.otpInput = '';
        this.step = 'otp';
        this.startTimer();
        if (this.mode === 'forgot' || this.mode === 'verify') {
          this.toast.show(response.message || 'If eligible, a code will be sent.');
        } else {
          this.toast.show('Check your email for the verification code.');
        }
      },
      error: error => {
        const text = apiErrorMessage(error);
        if (this.step === 'otp') this.otpError = text;
        else this.errorMessage = text;
      }
    });
  }

  get timerText(): string {
    return `${Math.floor(this.secondsLeft / 60)}:${String(this.secondsLeft % 60).padStart(2, '0')}`;
  }

  // This countdown is only for the resend button. Expiry and attempts
  // are enforced by the backend, never checked against any local OTP.
  private startTimer(): void {
    this.clearTimer();
    this.secondsLeft = 60;
    this.timerId = setInterval(() => {
      this.secondsLeft = Math.max(0, this.secondsLeft - 1);
      if (this.secondsLeft === 0) this.clearTimer();
    }, 1000);
  }

  private clearTimer(): void {
    if (this.timerId !== null) clearInterval(this.timerId);
    this.timerId = null;
  }

  onOtpInput(): void {
    this.otpInput = this.otpInput.replace(/\D/g, '').slice(0, 6);
    this.otpError = '';
  }

  resendOtp(): void {
    if (this.secondsLeft > 0 || this.sending || this.submitting) return;
    this.requestCode();
  }

  verifyOtp(): void {
    if (this.submitting || this.sending) return;
    if (!/^\d{6}$/.test(this.otpInput)) {
      this.otpError = 'Enter the 6-digit OTP';
      return;
    }
    if (this.mode === 'forgot' && (!this.password || this.password !== this.confirmPassword)) {
      this.otpError = 'Enter matching new passwords.';
      return;
    }
    this.submitting = true;
    this.otpError = '';
    const email = this.email.trim();
    const request = this.mode === 'forgot'
      ? this.authService.resetPassword(email, this.otpInput, this.password)
      : this.authService.verifyOtp(email, this.otpInput);

    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting = false)
    ).subscribe({
      next: () => {
        this.clearTimer();
        this.password = '';
        this.confirmPassword = '';
        this.otpInput = '';
        this.toast.show(this.mode === 'forgot' ? 'Password reset. Please log in.' : 'Email verified. Please log in.');
        void this.router.navigate(['/login'], { replaceUrl: true });
      },
      error: error => this.otpError = apiErrorMessage(error)
    });
  }

  backToForm(): void {
    this.clearTimer();
    this.otpInput = '';
    this.otpError = '';
    this.errorMessage = '';
    this.secondsLeft = 0;
    // Registration already created the account. Return to the verification route
    // so the user can request another code without trying to create it again.
    if (this.mode === 'register') {
      void this.router.navigate(['/verify-email'], { replaceUrl: true });
    } else {
      this.step = 'form';
    }
  }

  ngOnDestroy(): void { this.clearTimer(); }
}
