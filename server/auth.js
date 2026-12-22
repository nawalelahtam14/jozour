import crypto from 'node:crypto';
import { get, run } from './db.js';
import { now } from './utils.js';

let SECRET = process.env.JWT_SECRET || process.env.SESSION_SECRET || process.env.APP_SECRET || '';

export function initAuth() {
  if (SECRET) return;
  let row = get("SELECT value FROM settings WHERE key='jwt_secret'");
  if (row?.value) {
    SECRET = row.value;
  } else {
    SECRET = crypto.randomBytes(32).toString('hex');
    run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', ['jwt_secret', SECRET]);
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hash] = parts;
  const candidate = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

export function signToken(user) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, role: user.role, exp: Date.now() + 30 * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function publicUser(id) {
  return get(
    `SELECT id, name, email, phone, role, avatar_url, governorate, city, address, is_active, created_at
     FROM users WHERE id = ?`,
    [id]
  );
}

export function auth(roles = null) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const data = token ? verifyToken(token) : null;
    if (!data) return res.status(401).json({ error: 'يجب تسجيل الدخول للمتابعة' });
    const user = publicUser(data.id);
    if (!user || !user.is_active) return res.status(401).json({ error: 'الحساب غير متاح' });
    if (roles && !roles.includes(user.role)) return res.status(403).json({ error: 'غير مصرح لك بهذا الإجراء' });
    req.user = user;
    next();
  };
}

export function requireApprovedMerchant(req, res, next) {
  const merchant = get('SELECT * FROM merchants WHERE user_id = ?', [req.user.id]);
  if (!merchant) return res.status(403).json({ error: 'لا يوجد حساب تاجر مرتبط بهذا المستخدم' });
  if (merchant.status !== 'approved') {
    return res.status(403).json({
      error: 'حساب التاجر قيد المراجعة من الإدارة ولم يتم اعتماده بعد',
      merchant_status: merchant.status,
    });
  }
  req.merchant = merchant;
  next();
}

export { publicUser };
