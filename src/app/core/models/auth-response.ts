export interface AuthResponse {
  id: number;
  name: string;
  email: string;
  role: 'User' | 'Admin';
  accessToken: string;
  refreshToken: string;
}
