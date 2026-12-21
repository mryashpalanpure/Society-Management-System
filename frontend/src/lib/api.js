import axios from 'axios';

const STORAGE_KEY = 'societyhub.auth';

/** Tokens live in sessionStorage so separate tabs can hold independent sessions (e.g. secretary and flat owner). */
export const tokenStore = {
  get() {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    } catch {
      return null;
    }
  },
  set(tokens) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  },
  clear() {
    sessionStorage.removeItem(STORAGE_KEY);
  },
};

export const http = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api/v1' });

http.interceptors.request.use((config) => {
  const tokens = tokenStore.get();
  if (tokens?.accessToken) config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  return config;
});

let refreshing = null;

async function refreshTokens() {
  const tokens = tokenStore.get();
  const res = await axios.post(`${http.defaults.baseURL}/auth/refresh`, {
    refreshToken: tokens?.refreshToken,
  });
  tokenStore.set(res.data.data);
}

/** On an expired access token: refresh once (shared by parallel requests), then replay the request. */
export async function handleAuthFailure(error) {
  const original = error.config;
  const code = error.response?.data?.error?.code;
  if (error.response?.status === 401 && code === 'TOKEN_EXPIRED' && original && !original._retry) {
    original._retry = true;
    refreshing = refreshing || refreshTokens().finally(() => (refreshing = null));
    try {
      await refreshing;
      return http(original);
    } catch {
      tokenStore.clear();
      window.dispatchEvent(new Event('societyhub:logout'));
    }
  }
  return Promise.reject(error);
}
http.interceptors.response.use((res) => res, handleAuthFailure);

export const get = async (url, params) => (await http.get(url, { params })).data.data;
export const getPage = async (url, params) => {
  const body = (await http.get(url, { params })).data;
  return { items: body.data, meta: body.meta };
};
export const post = async (url, data, config) => (await http.post(url, data, config)).data.data;
export const patch = async (url, data) => (await http.patch(url, data)).data.data;
export const put = async (url, data, config) => (await http.put(url, data, config)).data.data;
export const del = async (url) => (await http.delete(url)).data.data;

/** Builds multipart form data, skipping empty values. */
export function toFormData(fields) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') form.append(key, value);
  });
  return form;
}

export const fetchBlob = async (key) =>
  (await http.get(`/files/${key}`, { responseType: 'blob' })).data;

/** Downloads an authenticated file (CSV / PDF) through a temporary link. */
export async function downloadFile(url, fallbackName) {
  const res = await http.get(url, { responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  URL.revokeObjectURL(href);
}

/** First validation detail if there is one, else the API message, else a generic text. */
export const errorMessage = (error) =>
  error?.response?.data?.error?.details?.[0]?.message ||
  error?.response?.data?.error?.message ||
  error?.message ||
  'Something went wrong';
