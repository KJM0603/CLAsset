import { apiRequest } from '@/api/client';
import type {
  AuthResponse,
  LoginRequest,
  SignupRequest,
} from '@/features/auth/types';

export function login(request: LoginRequest) {
  return apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: request,
  });
}

export function signup(request: SignupRequest) {
  return apiRequest<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: request,
  });
}
