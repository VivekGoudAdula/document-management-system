import axios, { AxiosError, AxiosHeaders, type AxiosInstance } from 'axios';
import { getStoredToken, clearAuth } from './auth';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api';

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const headers = AxiosHeaders.from(config.headers);
  if (config.data instanceof FormData) {
    headers.delete('Content-Type');
  }
  const token = getStoredToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  config.headers = headers;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401) {
      // Token invalid/expired — clear local auth so the app falls back to login.
      clearAuth();
      if (typeof window !== 'undefined') {
        // Soft signal so the auth store can react.
        window.dispatchEvent(new CustomEvent('auth:logout'));
      }
    }
    return Promise.reject(error);
  },
);

function formatFastApiDetail(detail: unknown): string | undefined {
  if (detail == null) return undefined;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && 'msg' in item) return String((item as { msg: unknown }).msg);
      try {
        return JSON.stringify(item);
      } catch {
        return String(item);
      }
    });
    return parts.join('; ');
  }
  if (typeof detail === 'object') {
    try {
      return JSON.stringify(detail);
    } catch {
      return String(detail);
    }
  }
  return String(detail);
}

export function extractApiError(error: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { message?: string; detail?: unknown }
      | undefined;
    const fromDetail = formatFastApiDetail(data?.detail);
    return data?.message ?? fromDetail ?? error.message ?? fallback;
  }
  if (error instanceof Error) return error.message;
  return fallback;
}
