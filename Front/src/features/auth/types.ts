export interface LoginRequest {
  email: string;
  password: string;
}

export interface SignupRequest extends LoginRequest {
  nickname: string;
}

export interface AuthResponse {
  userId: number;
  nickname: string;
  accessToken: string;
}
