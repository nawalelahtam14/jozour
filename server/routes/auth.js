import { Router } from 'express';
import crypto from 'node:crypto';
import { get, run, tx } from '../db.js';
import { auth, hashPassword, signToken, verifyPassword } from '../auth.js';
import { audit, bad, csv, notify, now, slugify, toNum } from '../utils.js';

const router = Router();

export function userPayload(userId) {
  const user = get(
    `SELECT id, name, email, phone, role, avatar_url, governorate, city, address, is_active, created_at
     FROM users WHERE id = ?`,
    [userId]
  );
  if (!user) return null;
  const out = { ...user };
  if (user.role === 'merchant') {
    const merchant = get('SELECT * FROM merchants WHERE user_id = ?', [userId]);
    out.merchant = merchant || null;
    if (merchant) {
      out.store = get('SELECT * FROM stores WHERE merchant_id = ?', [merchant.id]) || null;
    }
  }
  if (user.role === 'delivery') {
    out.agent = get('SELECT * FROM delivery_agents WHERE user_id = ?', [userId]) || null;
  }
  return out;
}

router.post('/register', (req, res) => {
  const { name, phone, email, password, governorate, city, address } = req.body || {};
  if (!name || !password || (!phone && !email)) {
    return bad(res, 400, 'الاسم وكلمة المرور ورقم الهاتف أو البريد الإلكتروني مطلوبة');
  }
  if (String(password).length < 6) return bad(res, 400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
  if (email && get('SELECT id FROM users WHERE lower(email) = lower(?)', [email])) {
    return bad(res, 409, 'البريد الإلكتروني مستخدم بالفعل');
  }
  if (phone && get('SELECT id FROM users WHERE phone = ?', [phone])) {
    return bad(res, 409, 'رقم الهاتف مستخدم بالفعل');
  }
  const userId = tx(() => {
    const { lastInsertRowid } = run(
      `INSERT INTO users(name,email,phone,password_hash,role,role_id,governorate,city,address,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [name, email || null, phone || null, hashPassword(password), 'customer', 1, governorate || null, city || null, address || null, now()]
    );
    run('INSERT INTO customers(user_id, created_at) VALUES(?,?)', [lastInsertRowid, now()]);
    return lastInsertRowid;
  });
  run('INSERT INTO carts(user_id, created_at) VALUES(?,?)', [userId, now()]);
  notify(userId, 'مرحبًا بك في جذور 🌿', 'تسوق منتجات سيناوية أصيلة من أفضل التجار والحرفيين.', 'welcome');
  const user = userPayload(userId);
  res.status(201).json({ token: signToken(user), user });
});

router.post('/merchant-register', (req, res) => {
  const b = req.body || {};
  const {
    name, phone, email, password, store_name: storeName, description, main_category_id: mainCategoryId,
    contact_phone: contactPhone, address, governorate, city, activity_proof: activityProof, logo_url: logoUrl,
  } = b;
  if (!name || !password || !phone || !storeName) {
    return bad(res, 400, 'الاسم ورقم الهاتف واسم المتجر وكلمة المرور مطلوبة');
  }
  if (String(password).length < 6) return bad(res, 400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
  if (email && get('SELECT id FROM users WHERE lower(email) = lower(?)', [email])) {
    return bad(res, 409, 'البريد الإلكتروني مستخدم بالفعل');
  }
  if (get('SELECT id FROM users WHERE phone = ?', [phone])) {
    return bad(res, 409, 'رقم الهاتف مستخدم بالفعل');
  }
  const categoryId = toNum(mainCategoryId, 0) || null;
  if (categoryId && !get('SELECT id FROM categories WHERE id = ?', [categoryId])) {
    return bad(res, 400, 'القسم المحدد غير موجود');
  }
  const userId = tx(() => {
    const { lastInsertRowid } = run(
      `INSERT INTO users(name,email,phone,password_hash,role,role_id,governorate,city,address,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [name, email || null, phone, hashPassword(password), 'merchant', 2, governorate || null, city || null, address || null, now()]
    );
    const m = run(
      `INSERT INTO merchants(user_id,store_name,logo_url,description,main_category_id,contact_phone,address,governorate,city,activity_proof,status,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      [lastInsertRowid, storeName, logoUrl || null, description || null, categoryId, contactPhone || phone, address || null, governorate || null, city || null, activityProof || null, 'pending', now()]
    );
    run(
      `INSERT INTO stores(merchant_id,name,slug,logo_url,description,category_id,governorate,city,address,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [m.lastInsertRowid, storeName, slugify(`${storeName}-${m.lastInsertRowid}`), logoUrl || null, description || null, categoryId, governorate || null, city || null, address || null, now()]
    );
    return lastInsertRowid;
  });
  audit(userId, 'merchant.register', 'merchants', null, { storeName });
  const user = userPayload(userId);
  res.status(201).json({ token: signToken(user), user });
});

router.post('/login', (req, res) => {
  const { identifier, email, phone, password } = req.body || {};
  const key = identifier || email || phone;
  if (!key || !password) return bad(res, 400, 'أدخل البريد الإلكتروني أو رقم الهاتف وكلمة المرور');
  const user = get('SELECT * FROM users WHERE lower(email) = lower(?) OR phone = ?', [key, key]);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return bad(res, 401, 'بيانات الدخول غير صحيحة');
  }
  if (!user.is_active) return bad(res, 403, 'تم إيقاف هذا الحساب، تواصل مع الدعم الفني');
  res.json({ token: signToken(user), user: userPayload(user.id) });
});

router.get('/me', auth(), (req, res) => {
  res.json({ user: userPayload(req.user.id) });
});

router.patch('/profile', auth(), (req, res) => {
  const { name, phone, governorate, city, address, avatar_url: avatarUrl } = req.body || {};
  if (phone && get('SELECT id FROM users WHERE phone = ? AND id <> ?', [phone, req.user.id])) {
    return bad(res, 409, 'رقم الهاتف مستخدم بالفعل');
  }
  run(
    `UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), governorate = ?, city = ?, address = ?, avatar_url = COALESCE(?, avatar_url)
     WHERE id = ?`,
    [name || null, phone || null, governorate ?? req.user.governorate, city ?? req.user.city, address ?? req.user.address, avatarUrl || null, req.user.id]
  );
  res.json({ user: userPayload(req.user.id) });
});

router.post('/change-password', auth(), (req, res) => {
  const { current_password: current, new_password: next } = req.body || {};
  if (!current || !next) return bad(res, 400, 'أدخل كلمة المرور الحالية والجديدة');
  if (String(next).length < 6) return bad(res, 400, 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل');
  const row = get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!verifyPassword(current, row.password_hash)) return bad(res, 400, 'كلمة المرور الحالية غير صحيحة');
  run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(next), req.user.id]);
  res.json({ ok: true });
});

router.post('/forgot-password', (req, res) => {
  const { email } = req.body || {};
  if (!email) return bad(res, 400, 'أدخل البريد الإلكتروني');
  const user = get('SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
  const out = { message: 'إذا كان البريد الإلكتروني مسجلاً لدينا فسيصلك رمز الاستعادة.' };
  if (user) {
    const code = String(crypto.randomInt(100000, 999999));
    run('INSERT INTO password_resets(email, code, expires_at, used) VALUES(?,?,?,0)', [email, code, new Date(Date.now() + 15 * 60000).toISOString()]);
    // Email/SMS delivery is not configured in this environment: expose the code to the caller.
    out.dev_code = code;
    out.delivery = 'none_configured';
  }
  res.json(out);
});

router.post('/reset-password', (req, res) => {
  const { email, code, password } = req.body || {};
  if (!email || !code || !password) return bad(res, 400, 'بيانات غير مكتملة');
  if (String(password).length < 6) return bad(res, 400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
  const user = get('SELECT id FROM users WHERE lower(email) = lower(?)', [email]);
  const reset = get('SELECT * FROM password_resets WHERE email = ? AND code = ? AND used = 0 ORDER BY id DESC LIMIT 1', [email, String(code)]);
  if (!user || !reset) return bad(res, 400, 'رمز الاستعادة غير صحيح');
  if (reset.expires_at < now()) return bad(res, 400, 'انتهت صلاحية رمز الاستعادة');
  tx(() => {
    run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(password), user.id]);
    run('UPDATE password_resets SET used = 1 WHERE id = ?', [reset.id]);
  });
  res.json({ ok: true });
});

export default router;
