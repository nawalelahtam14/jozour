import { all, get, run } from './db.js';

export const now = () => new Date().toISOString();

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const toNum = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

export const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

export const slugify = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || `x-${Date.now().toString(36)}`;

export const csv = (v) => {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean).join(',') || null;
  return v ? String(v) : null;
};

export const parseCSV = (v) =>
  v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : [];

export function setting(key, fallback = null) {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return row.value;
  }
}

export function setSetting(key, value) {
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [
    key,
    typeof value === 'string' ? value : JSON.stringify(value),
  ]);
}

export function getSettings() {
  const rows = all('SELECT key, value FROM settings');
  const out = {};
  for (const r of rows) {
    if (r.key === 'jwt_secret') continue;
    try {
      out[r.key] = JSON.parse(r.value);
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

export function notify(userId, title, body = null, type = 'info', link = null) {
  if (!userId) return;
  run('INSERT INTO notifications(user_id,title,body,type,link,created_at) VALUES(?,?,?,?,?,?)', [
    userId,
    title,
    body,
    type,
    link,
    now(),
  ]);
}

export function audit(userId, action, entity = null, entityId = null, meta = null) {
  run('INSERT INTO audit_logs(user_id,action,entity,entity_id,meta,created_at) VALUES(?,?,?,?,?,?)', [
    userId,
    action,
    entity,
    entityId,
    meta ? JSON.stringify(meta) : null,
    now(),
  ]);
}

export const bad = (res, status, message, extra = {}) => res.status(status).json({ error: message, ...extra });

export const money = (n) => round2(n);

export const statusLabels = {
  pending_merchant: 'في انتظار موافقة التاجر',
  accepted: 'تم قبول الطلب',
  preparing: 'قيد التجهيز',
  ready: 'جاهز للاستلام',
  out_for_delivery: 'خرج للتوصيل',
  delivered: 'تم التسليم',
  cancelled: 'تم الإلغاء',
  rejected: 'مرفوض من التاجر',
  partially_delivered: 'جزئيًا تم التسليم',
};
