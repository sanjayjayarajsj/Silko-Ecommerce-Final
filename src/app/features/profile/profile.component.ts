import { Component, DestroyRef, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { Address } from '../address/address.model';
import { User } from '../auth/user.model';
import { selectAddresses, selectAddressBusy, selectAddressError } from '../../store/address/address.selectors';
import { loadAddresses, addAddress, editAddress, setDefaultAddress, removeAddress, clearAddresses, addressMutationSuccess, addressMutationConfirmed } from '../../store/address/address.actions';
import { clearCart } from '../../store/cart/cart.actions';
import { clearWishlist } from '../../store/wishlist/wishlist.actions';
import { sanitizeNameInput,sanitizeAddressInput,sanitizePincodeInput,isValidName,isValidCity,isValidAddress,isValidPincode,isValidPhone, sanitizePhoneInput } from '../../shared/form-validators';
import { Actions, ofType } from '@ngrx/effects';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { apiErrorMessage } from '../../core/models/api-response';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog/confirmation-dialog.component';
import { MAX_ADDRESSES } from '../../store/address/address.state';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [AsyncPipe, RouterLink, FormsModule,ConfirmationDialogComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css'
})
export class ProfileComponent {
  private store = inject(Store);
  private authService = inject(AuthService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private actions$ = inject(Actions);
  readonly addressBusy = this.store.selectSignal(selectAddressBusy);
  readonly addressError = this.store.selectSignal(selectAddressError);
  editingAddressId: number | string | undefined;
  state = '';
  showPasswordForm = false;
  currentPassword = '';
  newPassword = '';
  confirmNewPassword = '';
  changingPassword = false;
  passwordError = '';

  user$ = this.authService.getCurrentUser();
  addresses$ = this.store.select(selectAddresses);
    readonly maxAddresses = MAX_ADDRESSES;
  private savedAddresses = this.store.selectSignal(selectAddresses);

  get addressLimitReached(): boolean {
    return this.savedAddresses().length >= MAX_ADDRESSES;
  }
  showAddForm = false;
  addressSubmitted = false;
  fullName = '';
  phone = '';
  address = '';
  city = '';
  pincode = '';
  uploadingPicture = false;
  showLogoutDialog = false;
showDeleteAddressDialog = false;
selectedAddressId: string | number | undefined;

  // ---------- Edit profile (name only, email cannot be changed) ----------
  editing = false;
  editName = '';
  editSubmitted = false;
  savingName = false;

  constructor() {
    this.store.dispatch(loadAddresses());
    this.actions$.pipe(ofType(addressMutationSuccess, addressMutationConfirmed), takeUntilDestroyed(this.destroyRef)).subscribe(action => {
      if (action.operation === 'add' || action.operation === 'edit') this.resetAddressForm();
    });
  }

  retryAddresses() { this.store.dispatch(loadAddresses()); }

  changePassword() {
    if (this.changingPassword) return;
    this.passwordError = '';
    if (!this.currentPassword || this.newPassword.length < 6 || this.newPassword !== this.confirmNewPassword) {
      this.passwordError = 'Enter your current password and matching new passwords (at least 6 characters).';
      return;
    }
    this.changingPassword = true;
    this.authService.changePassword(this.currentPassword, this.newPassword)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.currentPassword = this.newPassword = this.confirmNewPassword = '';
          this.authService.logout();
          this.toast.show('Password changed. Please log in again.');
          this.router.navigate(['/login']);
        },
        error: error => { this.changingPassword = false; this.passwordError = apiErrorMessage(error); }
      });
  }

  startEdit(user: User): void {
    this.editName = user.name;
    this.editSubmitted = false;
    this.editing = true;
  }

  cancelEdit(): void {
    this.editing = false;
    this.editSubmitted = false;
  }

  onEditNameInput(): void {
    this.editName = sanitizeNameInput(this.editName);
  }

  isValidEditName(): boolean {
    return isValidName(this.editName.trim());
  }

  saveName(user: User): void {
    this.editSubmitted = true;

    if (!this.isValidEditName()) {
      return;
    }

    const newName = this.editName.trim();

    // Nothing changed - just close the editor.
    if (newName === user.name) {
      this.cancelEdit();
      return;
    }

    if (!user.id || this.savingName) {
      return;
    }

    this.savingName = true;

    this.authService.updateName(user.id, newName).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.savingName = false;
        this.editing = false;
        this.editSubmitted = false;
        this.toast.show('Profile updated');
        // Re-fetch so the card shows the saved name (same approach as the picture upload).
        this.user$ = this.authService.getCurrentUser();
      },
      error: error => {
        this.savingName = false;
        this.toast.show(apiErrorMessage(error));
      }
    });
  }

openLogoutDialog(): void {
  this.showLogoutDialog = true;
}

closeLogoutDialog(): void {
  this.showLogoutDialog = false;
}

logout(): void {
  this.authService.logout();
  this.store.dispatch(clearCart());
  this.store.dispatch(clearWishlist());
  this.store.dispatch(clearAddresses());

  this.showLogoutDialog = false;

  this.toast.show('Logged out successfully');
  this.router.navigate(['/home']);
}

  onProfilePictureSelected(event: Event): void {
    (event.target as HTMLInputElement).value = '';
    // The backend currently accepts a profile URL; no verified upload endpoint.
    this.toast.show('Profile photo upload will be connected after cloud image setup.');
  }
  onFullNameInput(): void {
    this.fullName = sanitizeNameInput(this.fullName);
  }
  onPhoneInput(): void {
    this.phone = sanitizePhoneInput(this.phone);
  }
  isValidPhoneNumber(): boolean {
    return isValidPhone(this.phone);
  }
  onCityInput(): void {
    this.city = sanitizeNameInput(this.city);
  }
  onAddressInput(): void {
    this.address = sanitizeAddressInput(this.address);
  }
  onPincodeInput(): void {
    this.pincode = sanitizePincodeInput(this.pincode);
  }
  isValidFullName(): boolean {
    return isValidName(this.fullName);
  }
  isValidCityName(): boolean {
    return isValidCity(this.city);
  }
  isValidAddressLine(): boolean {
    return isValidAddress(this.address);
  }
  isValidPin(): boolean {
    return isValidPincode(this.pincode);
  }
  saveAddress() {
    if (this.addressBusy()) return;
    if (this.editingAddressId === undefined && this.addressLimitReached) {
      this.toast.show(`You can save up to ${MAX_ADDRESSES} addresses.`);
      return;
    }
    this.addressSubmitted = true;
    if (!this.isValidPhoneNumber() || !this.isValidFullName() || !this.isValidAddressLine() ||
      !this.isValidCityName() || !this.isValidPin() || !this.state.trim()) {
      this.toast.show('Please fill all address fields correctly');
      return;
    }
    const address: Address = {
      fullName: this.fullName, address: this.address, city: this.city,
      state: this.state, phone: this.phone, pincode: this.pincode
    };
    if (this.editingAddressId === undefined) this.store.dispatch(addAddress({ address }));
    else this.store.dispatch(editAddress({ id: this.editingAddressId, address }));
  }

  private resetAddressForm() {
    this.fullName = this.phone = this.address = this.city = this.state = this.pincode = '';
    this.editingAddressId = undefined;
    this.showAddForm = false;
    this.addressSubmitted = false;
  }

  startEditAddress(addr: Address) {
    if (this.addressBusy() || addr.id === undefined) return;
    this.editingAddressId = addr.id;
    this.fullName = addr.fullName;
    this.phone = addr.phone ?? '';
    this.address = addr.address;
    this.city = addr.city;
    this.state = addr.state ?? '';
    this.pincode = addr.pincode;
    this.showAddForm = true;
    this.addressSubmitted = false;
  }

  makeDefault(addr: Address) {
    if (!this.addressBusy() && addr.id !== undefined && !addr.isDefault)
      this.store.dispatch(setDefaultAddress({ id: addr.id }));
  }

  toggleAddForm(): void {
    if (this.addressBusy()) return;
    if (this.showAddForm) { this.resetAddressForm(); return; }
    if (this.addressLimitReached) {
      this.toast.show(`You can save up to ${MAX_ADDRESSES} addresses. Remove one to add another.`);
      return;
    }
    this.showAddForm = true;
  }
 openDeleteAddressDialog(id: string | number | undefined): void {
  if (id === undefined) {
    return;
  }

  this.selectedAddressId = id;
  this.showDeleteAddressDialog = true;
}

closeDeleteAddressDialog(): void {
  this.showDeleteAddressDialog = false;
  this.selectedAddressId = undefined;
}

deleteAddress(): void {
  if (this.addressBusy() || this.selectedAddressId === undefined) {
    return;
  }

  this.store.dispatch(
    removeAddress({ id: this.selectedAddressId })
  );


  this.closeDeleteAddressDialog();
}
}