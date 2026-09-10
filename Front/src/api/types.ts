export interface ApiErrorDetail {
  field: string;
  value: unknown;
  reason: string;
}

export interface ApiErrorResponse {
  status: number;
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}
