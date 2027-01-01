import { Address } from '../../features/address/address.model';
export interface AddressState {
  items: Address[];
  pending: number;
  error: string | null;
}
export const initialAddressState: AddressState = { items: [], pending: 0, error: null };
export const MAX_ADDRESSES = 5;
