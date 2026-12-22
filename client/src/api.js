// عميل API موحد + سياق المصادقة

const TOKEN_KEY = 'jozour_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export async function api(path, { method = 'GET', body, auth = true, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const token = getToken();
  if (auth && token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) {
    const err = new Error(data?.error || `خطأ في الطلب (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return raw ? { data, res } : data;
}
export const qs = (obj) => {
  const p = new URLSearchParams();
  Object.entries(obj || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export async function uploadImage(file) {
  const fd = new FormData();
  fd.append('image', file);
  const token = getToken();
  const res = await fetch('/api/upload', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: fd });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'تعذر رفع الصورة');
  return data;
}

export const money = (n) => `${Number(n || 0).toLocaleString('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ج.م`;
export const dateAr = (s) => {
  if (!s) return '—';
  try {
    return new Date(s).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' });
  } catch { return s; }
};
export const dayAr = (s) => {
  if (!s) return '—';
  try { return new Date(s).toLocaleDateString('ar-EG', { dateStyle: 'medium', numberingSystem: 'latn' }); } catch { return s; }
};
