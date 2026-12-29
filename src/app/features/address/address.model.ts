// Keep the UI's address/pincode naming while mapping the real API contract.
// The old Home/Work label is optional because UserService does not store it.
export interface Address {
  id?: string | number;
  userId?: number;
  type?: 'Home' | 'Work';
  fullName: string;
  address: string;
  city: string;
  state?: string;
  pincode: string;
  phone?: string;
  country?: string;
  isDefault?: boolean;
}
