import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { auth, hashPassword } from '../auth.js';
import { audit, bad, bool, getSettings, notify, now, round2, setSetting, setting, slugify, toNum } from '../utils.js';
import { cancelSubOrder, completeSubOrder, recalcOrderStatus } from '../orderService.js';

const router = Router();
router.use(auth(['admin']));

const log = (req, action, entity, id, meta) => audit(req.user.id, action, entity, id, meta);

/* ================= Overview ================= */

router.get('/stats', (req, res) => {
  const count = (sql, p = []) => get(sql, p)?.c || 0;
  const sum = (sql, p = []) => round2(get(sql, p)?.s || 0);
  const commissions = sum('SELECT COALESCE(SUM(amount),0) AS s FROM commissions');
  const deliveryFees = sum("SELECT COALESCE(SUM(delivery_fee),0) AS s FROM sub_orders WHERE status = 'delivered'");
  const deliveredSubs = count("SELECT COUNT(*) AS c FROM sub_orders WHERE status = 'delivered'");
  const agentPayouts = round2(deliveredSubs * Number(setting('agent_fee_per_order', 15)));
  const subscriptions = sum("SELECT COALESCE(SUM(price),0) AS s FROM store_subscriptions WHERE status = 'active'");
  const promotions = sum("SELECT COALESCE(SUM(amount),0) AS s FROM promotions WHERE status = 'approved'");
  const platformProfit = round2(commissions + subscriptions + promotions + deliveryFees - agentPayouts);

  res.json({
    customers: count("SELECT COUNT(*) AS c FROM users WHERE role = 'customer'"),
    merchants_total: count("SELECT COUNT(*) AS c FROM merchants"),
    merchants_pending: count("SELECT COUNT(*) AS c FROM merchants WHERE status = 'pending'"),
    merchants_approved: count("SELECT COUNT(*) AS c FROM merchants WHERE status = 'approved'"),
    active_stores: count("SELECT COUNT(*) AS c FROM stores s JOIN merchants m ON m.id = s.merchant_id WHERE s.is_active = 1 AND m.status = 'approved'"),
    products_total: count('SELECT COUNT(*) AS c FROM products'),
    products_approved: count("SELECT COUNT(*) AS c FROM products WHERE status = 'approved'"),
    products_pending: count("SELECT COUNT(*) AS c FROM products WHERE status = 'pending'"),
    orders_total: count('SELECT COUNT(*) AS c FROM orders'),
    orders_pending: count("SELECT COUNT(*) AS c FROM orders WHERE status = 'pending_merchant'"),
    orders_in_progress: count("SELECT COUNT(*) AS c FROM orders WHERE status IN ('accepted','preparing','ready','out_for_delivery')"),
    orders_completed: count("SELECT COUNT(*) AS c FROM orders WHERE status = 'delivered'"),
    orders_cancelled: count("SELECT COUNT(*) AS c FROM orders WHERE status = 'cancelled'"),
    orders_today: count('SELECT COUNT(*) AS c FROM orders WHERE substr(created_at,1,10) = ?', [now().slice(0, 10)]),
    gross_sales: sum('SELECT COALESCE(SUM(total),0) AS s FROM orders'),
    delivered_sales: sum("SELECT COALESCE(SUM(total),0) AS s FROM orders WHERE status = 'delivered'"),
    commissions_total: commissions,
    delivery_fees_total: deliveryFees,
    agent_payouts: agentPayouts,
    subscriptions_total: subscriptions,
    promotions_total: promotions,
    platform_profit: platformProfit,
    withdrawals_pending: count("SELECT COUNT(*) AS c FROM withdrawal_requests WHERE status = 'pending'"),
    open_complaints: count("SELECT COUNT(*) AS c FROM complaints WHERE status IN ('open','in_review')"),
    delivery_agents: count('SELECT COUNT(*) AS c FROM delivery_agents WHERE is_active = 1'),
  });
});

router.get('/charts', (req, res) => {
  const days = Math.min(90, Math.max(7, toNum(req.query.days, 14)));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const sales = all(
    `SELECT substr(created_at,1,10) AS day, COUNT(*) AS orders, COALESCE(SUM(total),0) AS total FROM orders WHERE created_at >= ? GROUP BY day ORDER BY day`,
    [since]
  );
  const byCategory = all(
    `SELECT c.name AS category, COALESCE(SUM(oi.line_total),0) AS sales, COALESCE(SUM(oi.qty),0) AS qty
     FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id
     GROUP BY c.id ORDER BY sales DESC`
  );
  const orderStatus = all('SELECT status, COUNT(*) AS c FROM orders GROUP BY status');
  const topStores = all(
    `SELECT s.name AS store, COALESCE(SUM(so.total),0) AS sales, COUNT(*) AS orders FROM sub_orders so JOIN stores s ON s.id = so.store_id
     WHERE so.status = 'delivered' GROUP BY s.id ORDER BY sales DESC LIMIT 5`
  );
  res.json({ sales, by_category: byCategory, order_status: orderStatus, top_stores: topStores });
});

/* ================= Categories ================= */

function categoryTree() {
  const cats = all('SELECT * FROM categories ORDER BY sort_order, id');
  return cats.map((c) => ({
    ...c,
    subcategories: all('SELECT * FROM subcategories WHERE category_id = ? ORDER BY sort_order, id', [c.id]),
    products_count: get("SELECT COUNT(*) AS c FROM products WHERE category_id = ? AND status = 'approved'", [c.id])?.c || 0,
  }));
}

router.get('/categories', (req, res) => {
  res.json({ items: categoryTree() });
});

router.post('/categories', (req, res) => {
  const { name, tagline, image_url: imageUrl, commission_rate: rate, sort_order: sortOrder } = req.body || {};
  if (!name) return bad(res, 400, 'اسم القسم مطلوب');
  let slug = slugify(req.body?.slug || name);
  if (get('SELECT id FROM categories WHERE slug = ?', [slug])) slug = `${slug}-${Date.now().toString(36)}`;
  const r = run('INSERT INTO categories(name,slug,tagline,image_url,commission_rate,sort_order,is_active,created_at) VALUES(?,?,?,?,?,?,?,?)', [
    name, slug, tagline || null, imageUrl || null, Math.min(60, Math.max(0, toNum(rate, 10))), toNum(sortOrder, 0), req.body?.is_active === undefined ? 1 : bool(req.body.is_active), now(),
  ]);
  log(req, 'category.create', 'category', r.lastInsertRowid, { name });
  res.status(201).json({ item: get('SELECT * FROM categories WHERE id = ?', [r.lastInsertRowid]) });
});

router.put('/categories/:id', (req, res) => {
  const cat = get('SELECT * FROM categories WHERE id = ?', [toNum(req.params.id)]);
  if (!cat) return bad(res, 404, 'القسم غير موجود');
  const b = req.body || {};
  const rate = b.commission_rate !== undefined ? Math.min(60, Math.max(0, toNum(b.commission_rate, cat.commission_rate))) : cat.commission_rate;
  run('UPDATE categories SET name=?, tagline=?, image_url=?, commission_rate=?, sort_order=?, is_active=? WHERE id = ?', [
    b.name ?? cat.name, b.tagline ?? cat.tagline, b.image_url ?? cat.image_url, rate, toNum(b.sort_order, cat.sort_order),
    b.is_active !== undefined ? bool(b.is_active) : cat.is_active, cat.id,
  ]);
  log(req, 'category.update', 'category', cat.id, { rate });
  res.json({ item: get('SELECT * FROM categories WHERE id = ?', [cat.id]) });
});

router.delete('/categories/:id', (req, res) => {
  const cat = get('SELECT * FROM categories WHERE id = ?', [toNum(req.params.id)]);
  if (!cat) return bad(res, 404, 'القسم غير موجود');
  if (get('SELECT id FROM products WHERE category_id = ? LIMIT 1', [cat.id])) {
    run('UPDATE categories SET is_active = 0 WHERE id = ?', [cat.id]);
    return res.json({ ok: true, archived: true, message: 'القسم يحتوي منتجات، تم إيقافه بدل حذفه' });
  }
  run('DELETE FROM categories WHERE id = ?', [cat.id]);
  log(req, 'category.delete', 'category', cat.id, { name: cat.name });
  res.json({ ok: true });
});

router.post('/categories/:id/subcategories', (req, res) => {
  const cat = get('SELECT * FROM categories WHERE id = ?', [toNum(req.params.id)]);
  if (!cat) return bad(res, 404, 'القسم غير موجود');
  if (!req.body?.name) return bad(res, 400, 'اسم التصنيف الفرعي مطلوب');
  const r = run('INSERT INTO subcategories(category_id,name,slug,sort_order,is_active) VALUES(?,?,?,?,?)', [
    cat.id, req.body.name, slugify(req.body.slug || req.body.name), toNum(req.body.sort_order, 0), 1,
  ]);
  res.status(201).json({ item: get('SELECT * FROM subcategories WHERE id = ?', [r.lastInsertRowid]) });
});

router.put('/subcategories/:id', (req, res) => {
  const sub = get('SELECT * FROM subcategories WHERE id = ?', [toNum(req.params.id)]);
  if (!sub) return bad(res, 404, 'التصنيف غير موجود');
  run('UPDATE subcategories SET name=?, sort_order=?, is_active=? WHERE id = ?', [
    req.body?.name ?? sub.name, toNum(req.body?.sort_order, sub.sort_order), req.body?.is_active !== undefined ? bool(req.body.is_active) : sub.is_active, sub.id,
  ]);
  res.json({ item: get('SELECT * FROM subcategories WHERE id = ?', [sub.id]) });
});

router.delete('/subcategories/:id', (req, res) => {
  const sub = get('SELECT * FROM subcategories WHERE id = ?', [toNum(req.params.id)]);
  if (!sub) return bad(res, 404, 'التصنيف غير موجود');
  run('UPDATE products SET subcategory_id = NULL WHERE subcategory_id = ?', [sub.id]);
  run('DELETE FROM subcategories WHERE id = ?', [sub.id]);
  res.json({ ok: true });
});

/* ================= Merchants ================= */

router.get('/merchants', (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const params = [];
  let where = '1=1';
  if (status && status !== 'all') {
    where += ' AND m.status = ?';
    params.push(status);
  }
  const rows = all(
    `SELECT m.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, s.id AS store_id, s.is_active AS store_active,
            s.rating_avg, (SELECT COUNT(*) FROM products WHERE store_id = s.id) AS products_count
     FROM merchants m JOIN users u ON u.id = m.user_id LEFT JOIN stores s ON s.merchant_id = m.id WHERE ${where} ORDER BY m.id DESC`,
    params
  );
  res.json({ items: rows });
});

router.put('/merchants/:id', (req, res) => {
  const m = get('SELECT * FROM merchants WHERE id = ?', [toNum(req.params.id)]);
  if (!m) return bad(res, 404, 'التاجر غير موجود');
  const action = req.body?.action;
  const ts = now();
  if (action === 'approve') {
    if (!get('SELECT id FROM stores WHERE merchant_id = ?', [m.id])) return bad(res, 400, 'المتجر لم يكمل بياناته بعد');
    run("UPDATE merchants SET status = 'approved', rejection_reason = NULL, reviewed_at = ? WHERE id = ?", [ts, m.id]);
    const store = get('SELECT id FROM stores WHERE merchant_id = ?', [m.id]);
    run('UPDATE stores SET is_active = 1 WHERE id = ?', [store.id]);
    notify(m.user_id, 'تمت الموافقة على متجرك 🎉', `متجر "${m.store_name}" أصبح مرئيًا للعملاء. أضف منتجاتك الآن وسيتم نشرها بعد المراجعة.`, 'account', '/merchant/products');
    log(req, 'merchant.approve', 'merchant', m.id);
  } else if (action === 'reject') {
    run("UPDATE merchants SET status = 'rejected', rejection_reason = ?, reviewed_at = ? WHERE id = ?", [req.body?.reason || 'لم يستوفِ المتجر متطلبات الانضمام', ts, m.id]);
    run('UPDATE stores SET is_active = 0 WHERE merchant_id = ?', [m.id]);
    notify(m.user_id, 'طلب انضمام متجرك لم يُقبل', `السبب: ${req.body?.reason || 'لم يستوفِ المتجر متطلبات الانضمام'}. يمكنك تحديث البيانات وإعادة الإرسال.`, 'account', '/merchant/profile');
    log(req, 'merchant.reject', 'merchant', m.id, { reason: req.body?.reason });
  } else if (action === 'suspend') {
    run("UPDATE merchants SET status = 'suspended', reviewed_at = ? WHERE id = ?", [ts, m.id]);
    run('UPDATE stores SET is_active = 0 WHERE merchant_id = ?', [m.id]);
    notify(m.user_id, 'تم إيقاف حساب متجرك', `السبب: ${req.body?.reason || 'مخالفة سياسات المنصة'}`, 'account', '/merchant/profile');
    log(req, 'merchant.suspend', 'merchant', m.id, { reason: req.body?.reason });
  } else if (action === 'reactivate') {
    run("UPDATE merchants SET status = 'approved', reviewed_at = ? WHERE id = ?", [ts, m.id]);
    run('UPDATE stores SET is_active = 1 WHERE merchant_id = ?', [m.id]);
    log(req, 'merchant.reactivate', 'merchant', m.id);
  } else if (action === 'commission') {
    const rate = req.body?.commission_rate;
    if (rate !== null && rate !== '' && !(Number(rate) >= 0 && Number(rate) <= 60)) return bad(res, 400, 'نسبة العمولة يجب أن تكون بين 0 و 60');
    run('UPDATE merchants SET commission_rate = ? WHERE id = ?', [rate === null || rate === '' ? null : Number(rate), m.id]);
    log(req, 'merchant.commission', 'merchant', m.id, { rate });
  } else {
    return bad(res, 400, 'إجراء غير معروف');
  }
  res.json({ item: get('SELECT * FROM merchants WHERE id = ?', [m.id]) });
});

/* ================= Products ================= */

router.get('/products', (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const q = String(req.query.q || '').trim();
  const params = [];
  const where = [];
  if (status && status !== 'all') { where.push('p.status = ?'); params.push(status); }
  if (q) { where.push('(p.name LIKE ? OR s.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const rows = all(
    `SELECT p.*, s.name AS store_name, m.store_name AS merchant_name, c.name AS category_name, sc.name AS subcategory_name
     FROM products p JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id
     JOIN categories c ON c.id = p.category_id LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY CASE p.status WHEN 'pending' THEN 0 ELSE 1 END, p.id DESC LIMIT 300`,
    params
  );
  res.json({
    items: rows.map((p) => ({ ...p, image: get('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id LIMIT 1', [p.id])?.url || null })),
  });
});

router.put('/products/:id', (req, res) => {
  const p = get('SELECT * FROM products WHERE id = ?', [toNum(req.params.id)]);
  if (!p) return bad(res, 404, 'المنتج غير موجود');
  const action = req.body?.action;
  if (action === 'approve') {
    if (!get('SELECT id FROM product_images WHERE product_id = ? LIMIT 1', [p.id])) return bad(res, 400, 'لا يمكن نشر منتج بدون صورة');
    run("UPDATE products SET status = 'approved', reject_reason = NULL, updated_at = ? WHERE id = ?", [now(), p.id]);
    const store = get('SELECT s.merchant_id, m.user_id FROM stores s JOIN merchants m ON m.id = s.merchant_id WHERE s.id = ?', [p.store_id]);
    notify(store?.user_id, 'تمت الموافقة على منتجك ✅', `منتج "${p.name}" أصبح معروضًا للعملاء.`, 'product', '/merchant/products');
  } else if (action === 'reject') {
    run("UPDATE products SET status = 'rejected', reject_reason = ?, updated_at = ? WHERE id = ?", [req.body?.reason || 'لم يستوفِ المنتج متطلبات المحتوى', now(), p.id]);
    const store = get('SELECT s.merchant_id, m.user_id FROM stores s JOIN merchants m ON m.id = s.merchant_id WHERE s.id = ?', [p.store_id]);
    notify(store?.user_id, 'منتجك يحتاج تعديلًا', `السبب: ${req.body?.reason || 'لم يستوفِ المنتج متطلبات المحتوى'}`, 'product', '/merchant/products');
  } else if (action === 'disable') {
    run("UPDATE products SET status = 'disabled', reject_reason = ?, updated_at = ? WHERE id = ?", [req.body?.reason || 'إيقاف من الإدارة', now(), p.id]);
  } else if (action === 'enable') {
    run("UPDATE products SET status = 'approved', reject_reason = NULL, updated_at = ? WHERE id = ?", [now(), p.id]);
  } else if (action === 'feature') {
    const days = Math.min(60, Math.max(1, toNum(req.body?.days, 7)));
    const until = new Date(Date.now() + days * 864e5).toISOString();
    run('UPDATE products SET is_featured = 1, featured_until = ?, updated_at = ? WHERE id = ?', [until, now(), p.id]);
  } else if (action === 'unfeature') {
    run('UPDATE products SET is_featured = 0, featured_until = NULL, updated_at = ? WHERE id = ?', [now(), p.id]);
  } else if (action === 'edit') {
    const b = req.body || {};
    run('UPDATE products SET name=?, price=?, discount_price=?, stock=?, category_id=?, is_cold_chain=?, updated_at=? WHERE id = ?', [
      b.name ?? p.name, round2(toNum(b.price, p.price)), b.discount_price === undefined ? p.discount_price : (b.discount_price ? round2(toNum(b.discount_price)) : null),
      Math.max(0, Math.floor(toNum(b.stock, p.stock))), toNum(b.category_id, p.category_id), b.is_cold_chain !== undefined ? bool(b.is_cold_chain) : p.is_cold_chain, now(), p.id,
    ]);
  } else return bad(res, 400, 'إجراء غير معروف');
  log(req, `product.${action}`, 'product', p.id, { reason: req.body?.reason });
  res.json({ item: get('SELECT * FROM products WHERE id = ?', [p.id]) });
});

/* ================= Orders ================= */

router.get('/orders', (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const params = [];
  const where = [];
  if (status && status !== 'all') { where.push('o.status = ?'); params.push(status); }
  const rows = all(
    `SELECT o.*, u.email AS customer_email, (SELECT COUNT(*) FROM sub_orders so WHERE so.order_id = o.id) AS sub_orders_count
     FROM orders o JOIN users u ON u.id = o.user_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.id DESC LIMIT 200`,
    params
  );
  res.json({ items: rows });
});

router.get('/orders/:id', (req, res) => {
  const o = get('SELECT o.*, u.email AS customer_email FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?', [toNum(req.params.id)]);
  if (!o) return bad(res, 404, 'الطلب غير موجود');
  const subs = all(
    `SELECT so.*, s.name AS store_name, da.name AS agent_name, z.area AS zone_area FROM sub_orders so JOIN stores s ON s.id = so.store_id
     LEFT JOIN delivery_agents da ON da.id = so.delivery_agent_id LEFT JOIN delivery_zones z ON z.id = so.zone_id WHERE so.order_id = ? ORDER BY so.id`,
    [o.id]
  );
  res.json({
    order: o,
    subOrders: subs.map((so) => ({ ...so, items: all('SELECT * FROM order_items WHERE sub_order_id = ?', [so.id]) })),
    payments: all('SELECT * FROM payments WHERE order_id = ?', [o.id]),
  });
});

router.post('/orders/:id/cancel', (req, res) => {
  const o = get('SELECT * FROM orders WHERE id = ?', [toNum(req.params.id)]);
  if (!o) return bad(res, 404, 'الطلب غير موجود');
  if (['delivered', 'cancelled'].includes(o.status)) return bad(res, 400, 'لا يمكن إلغاء الطلب في حالته الحالية');
  tx(() => {
    for (const s of all('SELECT id FROM sub_orders WHERE order_id = ?', [o.id])) cancelSubOrder(s.id, req.body?.reason || 'إلغاء من الإدارة');
    recalcOrderStatus(o.id);
  });
  notify(o.user_id, 'تم إلغاء طلبك', `تم إلغاء الطلب ${o.code} من الإدارة. السبب: ${req.body?.reason || 'مراجعة إدارية'}`, 'order', `/orders/${o.id}`);
  log(req, 'order.cancel', 'order', o.id, { reason: req.body?.reason });
  res.json({ order: get('SELECT * FROM orders WHERE id = ?', [o.id]) });
});

router.put('/sub-orders/:id/assign', (req, res) => {
  const so = get('SELECT * FROM sub_orders WHERE id = ?', [toNum(req.params.id)]);
  if (!so) return bad(res, 404, 'الطلب الفرعي غير موجود');
  const agent = get('SELECT * FROM delivery_agents WHERE id = ? AND is_active = 1', [toNum(req.body?.agent_id)]);
  if (!agent) return bad(res, 400, 'اختر مندوب توصيل نشط');
  if (!['accepted', 'preparing', 'ready'].includes(so.status)) return bad(res, 400, 'الإسناد متاح للطلبات المقبولة أو الجاهزة فقط');
  tx(() => {
    run('UPDATE sub_orders SET delivery_agent_id = ? WHERE id = ?', [agent.id, so.id]);
    const existing = get('SELECT id FROM deliveries WHERE sub_order_id = ?', [so.id]);
    if (existing) run("UPDATE deliveries SET agent_id = ?, status = 'assigned' WHERE id = ?", [agent.id, existing.id]);
    else run("INSERT INTO deliveries(sub_order_id,agent_id,status) VALUES(?,?,?)", [so.id, agent.id, 'assigned']);
  });
  notify(agent.user_id, 'مهمة توصيل جديدة', `تم إسناد الطلب الفرعي #${so.id} إليك. راجع التفاصيل واقبل المهمة.`, 'delivery', '/delivery');
  log(req, 'suborder.assign', 'sub_order', so.id, { agent_id: agent.id });
  res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]) });
});

router.put('/sub-orders/:id/status', (req, res) => {
  const so = get('SELECT * FROM sub_orders WHERE id = ?', [toNum(req.params.id)]);
  if (!so) return bad(res, 404, 'الطلب الفرعي غير موجود');
  const target = req.body?.status;
  if (target === 'delivered') {
    const out = completeSubOrder(so.id);
    if (out.error) return bad(res, 400, out.error);
    return res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]) });
  }
  if (target === 'cancelled') {
    cancelSubOrder(so.id, req.body?.reason || 'إلغاء من الإدارة');
    return res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]) });
  }
  if (!['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(target)) return bad(res, 400, 'حالة غير مسموحة');
  run('UPDATE sub_orders SET status = ? WHERE id = ?', [target, so.id]);
  recalcOrderStatus(so.order_id);
  log(req, 'suborder.status', 'sub_order', so.id, { status: target });
  res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]) });
});

/* ================= Customers ================= */

router.get('/customers', (req, res) => {
  const q = String(req.query.q || '').trim();
  const params = [];
  let where = "u.role = 'customer'";
  if (q) { where += ' AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const rows = all(
    `SELECT u.id, u.name, u.email, u.phone, u.governorate, u.city, u.is_active, u.created_at,
            (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS orders_count, (SELECT COALESCE(SUM(total),0) FROM orders o WHERE o.user_id = u.id) AS total_spent
     FROM users u WHERE ${where} ORDER BY u.id DESC LIMIT 200`,
    params
  );
  res.json({ items: rows });
});

router.put('/users/:id/status', (req, res) => {
  const user = get('SELECT * FROM users WHERE id = ?', [toNum(req.params.id)]);
  if (!user) return bad(res, 404, 'المستخدم غير موجود');
  if (user.role === 'admin') return bad(res, 403, 'لا يمكن تعطيل حساب إداري');
  run('UPDATE users SET is_active = ? WHERE id = ?', [bool(req.body?.is_active), user.id]);
  log(req, 'user.status', 'user', user.id, { is_active: bool(req.body?.is_active) });
  res.json({ item: get('SELECT id, name, email, phone, role, is_active FROM users WHERE id = ?', [user.id]) });
});

/* ================= Delivery agents & zones ================= */

router.get('/agents', (req, res) => {
  const items = all(
    `SELECT da.*, u.email, u.is_active AS user_active, (SELECT COUNT(*) FROM sub_orders so WHERE so.delivery_agent_id = da.id AND so.status = 'delivered') AS deliveries_count
     FROM delivery_agents da JOIN users u ON u.id = da.user_id ORDER BY da.id DESC`
  );
  res.json({ items });
});

router.post('/agents', (req, res) => {
  const { name, email, phone, password, vehicle, governorate } = req.body || {};
  if (!name || !email || !password) return bad(res, 400, 'الاسم والبريد وكلمة المرور مطلوبة');
  if (String(password).length < 6) return bad(res, 400, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل');
  if (get('SELECT id FROM users WHERE email = ?', [String(email).toLowerCase()])) return bad(res, 400, 'البريد مستخدم بالفعل');
  if (phone && get('SELECT id FROM users WHERE phone = ?', [phone])) return bad(res, 400, 'رقم الهاتف مستخدم بالفعل');
  const out = tx(() => {
    const u = run("INSERT INTO users(name,email,phone,password_hash,role,role_id,governorate,is_active,created_at) VALUES(?,?,?,?, 'delivery', 4, ?,1,?)", [
      name, String(email).toLowerCase(), phone || null, hashPassword(String(password)), governorate || null, now(),
    ]);
    const a = run('INSERT INTO delivery_agents(user_id,name,phone,vehicle,governorate,is_active,created_at) VALUES(?,?,?,?,?,1,?)', [
      u.lastInsertRowid, name, phone || null, vehicle || null, governorate || null, now(),
    ]);
    return a.lastInsertRowid;
  });
  log(req, 'agent.create', 'delivery_agent', out);
  res.status(201).json({ item: get('SELECT * FROM delivery_agents WHERE id = ?', [out]) });
});

router.put('/agents/:id', (req, res) => {
  const a = get('SELECT * FROM delivery_agents WHERE id = ?', [toNum(req.params.id)]);
  if (!a) return bad(res, 404, 'المندوب غير موجود');
  run('UPDATE delivery_agents SET name=?, phone=?, vehicle=?, governorate=?, is_active=? WHERE id = ?', [
    req.body?.name ?? a.name, req.body?.phone ?? a.phone, req.body?.vehicle ?? a.vehicle, req.body?.governorate ?? a.governorate,
    req.body?.is_active !== undefined ? bool(req.body.is_active) : a.is_active, a.id,
  ]);
  if (req.body?.is_active !== undefined) run('UPDATE users SET is_active = ? WHERE id = ?', [bool(req.body.is_active), a.user_id]);
  res.json({ item: get('SELECT * FROM delivery_agents WHERE id = ?', [a.id]) });
});

router.get('/zones', (req, res) => {
  res.json({ items: all('SELECT * FROM delivery_zones ORDER BY governorate, city, area') });
});

router.post('/zones', (req, res) => {
  const { governorate, city, area, fee, eta_hours: eta, supports_cold_chain: cold } = req.body || {};
  if (!governorate || !city || !area) return bad(res, 400, 'أدخل المحافظة والمدينة والمنطقة');
  const r = run('INSERT INTO delivery_zones(governorate,city,area,fee,eta_hours,supports_cold_chain,is_active) VALUES(?,?,?,?,?,?,1)', [
    governorate, city, area, round2(toNum(fee, 40)), Math.max(1, toNum(eta, 24)), cold === undefined ? 1 : bool(cold),
  ]);
  log(req, 'zone.create', 'zone', r.lastInsertRowid, { area });
  res.status(201).json({ item: get('SELECT * FROM delivery_zones WHERE id = ?', [r.lastInsertRowid]) });
});

router.put('/zones/:id', (req, res) => {
  const z = get('SELECT * FROM delivery_zones WHERE id = ?', [toNum(req.params.id)]);
  if (!z) return bad(res, 404, 'المنطقة غير موجودة');
  const b = req.body || {};
  run('UPDATE delivery_zones SET governorate=?, city=?, area=?, fee=?, eta_hours=?, supports_cold_chain=?, is_active=? WHERE id = ?', [
    b.governorate ?? z.governorate, b.city ?? z.city, b.area ?? z.area, round2(toNum(b.fee, z.fee)), Math.max(1, toNum(b.eta_hours, z.eta_hours)),
    b.supports_cold_chain !== undefined ? bool(b.supports_cold_chain) : z.supports_cold_chain, b.is_active !== undefined ? bool(b.is_active) : z.is_active, z.id,
  ]);
  res.json({ item: get('SELECT * FROM delivery_zones WHERE id = ?', [z.id]) });
});

router.delete('/zones/:id', (req, res) => {
  const z = get('SELECT * FROM delivery_zones WHERE id = ?', [toNum(req.params.id)]);
  if (!z) return bad(res, 404, 'المنطقة غير موجودة');
  if (get('SELECT id FROM sub_orders WHERE zone_id = ? LIMIT 1', [z.id])) {
    run('UPDATE delivery_zones SET is_active = 0 WHERE id = ?', [z.id]);
    return res.json({ ok: true, archived: true, message: 'المنطقة مستخدمة في طلبات سابقة، تم تعطيلها بدل حذفها' });
  }
  run('DELETE FROM delivery_zones WHERE id = ?', [z.id]);
  res.json({ ok: true });
});

/* ================= Commission ledger ================= */

router.get('/commissions', (req, res) => {
  const items = all(
    `SELECT c.*, s.name AS store_name, o.code AS order_code, so.delivered_at FROM commissions c JOIN stores s ON s.id = c.store_id
     JOIN sub_orders so ON so.id = c.sub_order_id JOIN orders o ON o.id = so.order_id ORDER BY c.id DESC LIMIT 200`
  );
  const totals = get("SELECT COALESCE(SUM(amount),0) AS total, COALESCE(SUM(base_amount),0) AS base FROM commissions WHERE status = 'settled'");
  const byCategory = all(
    `SELECT COALESCE(cat.name, 'غير محدد') AS category, COUNT(*) AS c, COALESCE(SUM(c.amount),0) AS amount FROM commissions c
     LEFT JOIN categories cat ON cat.id = c.category_id GROUP BY cat.id ORDER BY amount DESC`
  );
  res.json({ items, totals: { total: round2(totals.total), base: round2(totals.base) }, by_category: byCategory });
});

/* ================= Coupons ================= */

router.get('/coupons', (req, res) => {
  res.json({ items: all('SELECT * FROM coupons ORDER BY id DESC') });
});

router.post('/coupons', (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase();
  if (!code) return bad(res, 400, 'أدخل كود الخصم');
  if (get('SELECT id FROM coupons WHERE upper(code) = ?', [code])) return bad(res, 400, 'الكود مستخدم بالفعل');
  if (!(toNum(b.value) > 0)) return bad(res, 400, 'أدخل قيمة خصم صحيحة');
  if (b.type === 'percent' && toNum(b.value) > 100) return bad(res, 400, 'نسبة الخصم لا تتجاوز 100%');
  const r = run(
    'INSERT INTO coupons(code,type,value,min_order,max_discount,usage_limit,starts_at,ends_at,is_active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
    [code, b.type === 'fixed' ? 'fixed' : 'percent', round2(toNum(b.value)), round2(toNum(b.min_order, 0)), b.max_discount ? round2(toNum(b.max_discount)) : null,
      b.usage_limit ? Math.floor(toNum(b.usage_limit)) : null, b.starts_at || null, b.ends_at || null, b.is_active === undefined ? 1 : bool(b.is_active), now()]
  );
  log(req, 'coupon.create', 'coupon', r.lastInsertRowid, { code });
  res.status(201).json({ item: get('SELECT * FROM coupons WHERE id = ?', [r.lastInsertRowid]) });
});

router.put('/coupons/:id', (req, res) => {
  const c = get('SELECT * FROM coupons WHERE id = ?', [toNum(req.params.id)]);
  if (!c) return bad(res, 404, 'الكوبون غير موجود');
  const b = req.body || {};
  run('UPDATE coupons SET type=?, value=?, min_order=?, max_discount=?, usage_limit=?, starts_at=?, ends_at=?, is_active=? WHERE id = ?', [
    b.type === 'fixed' ? 'fixed' : b.type === 'percent' ? 'percent' : c.type, round2(toNum(b.value, c.value)), round2(toNum(b.min_order, c.min_order)),
    b.max_discount === null || b.max_discount === '' ? null : round2(toNum(b.max_discount, c.max_discount)), b.usage_limit === null || b.usage_limit === '' ? null : Math.floor(toNum(b.usage_limit, c.usage_limit)),
    b.starts_at ?? c.starts_at, b.ends_at ?? c.ends_at, b.is_active !== undefined ? bool(b.is_active) : c.is_active, c.id,
  ]);
  res.json({ item: get('SELECT * FROM coupons WHERE id = ?', [c.id]) });
});

router.delete('/coupons/:id', (req, res) => {
  const c = get('SELECT * FROM coupons WHERE id = ?', [toNum(req.params.id)]);
  if (!c) return bad(res, 404, 'الكوبون غير موجود');
  if (get('SELECT id FROM orders WHERE coupon_id = ? LIMIT 1', [c.id])) {
    run('UPDATE coupons SET is_active = 0 WHERE id = ?', [c.id]);
    return res.json({ ok: true, archived: true, message: 'الكوبون مستخدم في طلبات، تم تعطيله بدل حذفه' });
  }
  run('DELETE FROM coupons WHERE id = ?', [c.id]);
  res.json({ ok: true });
});

/* ================= Banners & home content ================= */

router.get('/banners', (req, res) => {
  res.json({ items: all('SELECT * FROM banners ORDER BY position, id') });
});

router.post('/banners', (req, res) => {
  const b = req.body || {};
  if (!b.title) return bad(res, 400, 'أدخل عنوان الإعلان');
  const r = run('INSERT INTO banners(title,subtitle,image_url,link,position,starts_at,ends_at,is_active,created_at) VALUES(?,?,?,?,?,?,?,?,?)', [
    b.title, b.subtitle || null, b.image_url || null, b.link || null, toNum(b.position, 0), b.starts_at || null, b.ends_at || null, b.is_active === undefined ? 1 : bool(b.is_active), now(),
  ]);
  log(req, 'banner.create', 'banner', r.lastInsertRowid);
  res.status(201).json({ item: get('SELECT * FROM banners WHERE id = ?', [r.lastInsertRowid]) });
});

router.put('/banners/:id', (req, res) => {
  const bn = get('SELECT * FROM banners WHERE id = ?', [toNum(req.params.id)]);
  if (!bn) return bad(res, 404, 'الإعلان غير موجود');
  const b = req.body || {};
  run('UPDATE banners SET title=?, subtitle=?, image_url=?, link=?, position=?, starts_at=?, ends_at=?, is_active=? WHERE id = ?', [
    b.title ?? bn.title, b.subtitle ?? bn.subtitle, b.image_url ?? bn.image_url, b.link ?? bn.link, toNum(b.position, bn.position),
    b.starts_at === '' ? null : b.starts_at ?? bn.starts_at, b.ends_at === '' ? null : b.ends_at ?? bn.ends_at, b.is_active !== undefined ? bool(b.is_active) : bn.is_active, bn.id,
  ]);
  res.json({ item: get('SELECT * FROM banners WHERE id = ?', [bn.id]) });
});

router.delete('/banners/:id', (req, res) => {
  const bn = get('SELECT * FROM banners WHERE id = ?', [toNum(req.params.id)]);
  if (!bn) return bad(res, 404, 'الإعلان غير موجود');
  run('DELETE FROM banners WHERE id = ?', [bn.id]);
  res.json({ ok: true });
});

/* ================= Settings ================= */

router.get('/settings', (req, res) => {
  res.json({ settings: getSettings() });
});

router.put('/settings', (req, res) => {
  const allowed = [
    'commission_rate_default', 'default_commission', 'auto_approve_products', 'low_stock_threshold', 'min_withdrawal', 'agent_fee_per_order',
    'featured_product_price_per_day', 'featured_store_price_per_day', 'subscription_plans', 'merchant_services', 'payment_online_enabled',
    'currency_symbol', 'app_name', 'support_phone', 'support_email', 'delivery_empty_message',
  ];
  const b = req.body || {};
  for (const key of allowed) {
    if (b[key] !== undefined) setSetting(key, b[key]);
  }
  if (b.default_commission !== undefined) setSetting('default_commission', toNum(b.default_commission, 10));
  log(req, 'settings.update', 'settings', null, Object.keys(b));
  res.json({ settings: getSettings() });
});

/* ================= Complaints ================= */

router.get('/complaints', (req, res) => {
  const items = all(
    `SELECT c.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone FROM complaints c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 200`
  );
  res.json({ items });
});

router.put('/complaints/:id', (req, res) => {
  const c = get('SELECT * FROM complaints WHERE id = ?', [toNum(req.params.id)]);
  if (!c) return bad(res, 404, 'الشكوى غير موجودة');
  const status = ['open', 'in_review', 'resolved', 'closed'].includes(req.body?.status) ? req.body.status : c.status;
  run('UPDATE complaints SET status = ?, reply = ?, updated_at = ? WHERE id = ?', [status, req.body?.reply ?? c.reply, now(), c.id]);
  if (req.body?.reply) notify(c.user_id, 'رد على شكواك / استفسارك', req.body.reply, 'support', '/account/support');
  notify(c.user_id, 'تحديث حالة الشكوى', `حالة الشكوى "${c.subject}" أصبحت: ${status}`, 'support', '/account/support');
  log(req, 'complaint.update', 'complaint', c.id, { status });
  res.json({ item: get('SELECT * FROM complaints WHERE id = ?', [c.id]) });
});

/* ================= Withdrawals ================= */

router.get('/withdrawals', (req, res) => {
  const items = all(
    `SELECT w.*, m.store_name, u.name AS merchant_name, u.phone AS merchant_phone FROM withdrawal_requests w JOIN merchants m ON m.id = w.merchant_id JOIN users u ON u.id = m.user_id ORDER BY w.id DESC`
  );
  res.json({ items });
});

router.put('/withdrawals/:id', (req, res) => {
  const w = get('SELECT * FROM withdrawal_requests WHERE id = ?', [toNum(req.params.id)]);
  if (!w) return bad(res, 404, 'طلب السحب غير موجود');
  const action = req.body?.action;
  const merchant = get('SELECT * FROM merchants WHERE id = ?', [w.merchant_id]);
  if (action === 'paid' || action === 'approved') {
    if (!['pending', 'approved'].includes(w.status)) return bad(res, 400, 'لا يمكن تغيير حالة هذا الطلب');
    run('UPDATE withdrawal_requests SET status = ?, admin_note = ?, processed_at = ? WHERE id = ?', [action === 'paid' ? 'paid' : 'approved', req.body?.admin_note || w.admin_note, now(), w.id]);
    if (action === 'paid') {
      run('INSERT INTO transactions(merchant_id,type,amount,ref_type,ref_id,note,created_at) VALUES(?,?,?,?,?,?,?)', [
        w.merchant_id, 'withdrawal', -round2(w.amount), 'withdrawal', w.id, 'تحويل مستحقات', now(),
      ]);
      notify(merchant.user_id, 'تم تحويل مستحقاتك 💸', `تم تحويل ${w.amount} ج.م إلى حسابك.`, 'finance', '/merchant/finance');
    }
  } else if (action === 'reject') {
    if (!['pending', 'approved'].includes(w.status)) return bad(res, 400, 'لا يمكن رفض هذا الطلب');
    run("UPDATE withdrawal_requests SET status = 'rejected', admin_note = ?, processed_at = ? WHERE id = ?", [req.body?.admin_note || 'مرفوض', now(), w.id]);
    notify(merchant.user_id, 'طلب السحب مرفوض', `السبب: ${req.body?.admin_note || 'راجع بيانات حسابك البنكي'}`, 'finance', '/merchant/finance');
  } else return bad(res, 400, 'إجراء غير معروف');
  notify(merchant.user_id, 'تحديث طلب السحب', `طلب سحب ${w.amount} ج.م أصبح في حالة: ${action}`, 'finance', '/merchant/finance');
  log(req, 'withdrawal.' + action, 'withdrawal', w.id);
  res.json({ item: get('SELECT * FROM withdrawal_requests WHERE id = ?', [w.id]) });
});

/* ================= Promotions / subscriptions / services / B2B ================= */

router.get('/promotions', (req, res) => {
  const items = all(
    `SELECT pr.*, s.name AS store_name, p.name AS product_name FROM promotions pr JOIN stores s ON s.id = pr.store_id LEFT JOIN products p ON p.id = pr.product_id ORDER BY pr.id DESC`
  );
  res.json({ items });
});

router.put('/promotions/:id', (req, res) => {
  const pr = get('SELECT * FROM promotions WHERE id = ?', [toNum(req.params.id)]);
  if (!pr) return bad(res, 404, 'الطلب غير موجود');
  if (pr.status !== 'pending') return bad(res, 400, 'تمت معالجة هذا الطلب مسبقًا');
  const merchant = get('SELECT * FROM merchants WHERE id = ?', [pr.merchant_id]);
  if (req.body?.action === 'approve') {
    const starts = now();
    const ends = new Date(Date.now() + pr.days * 864e5).toISOString();
    tx(() => {
      run("UPDATE promotions SET status = 'approved', starts_at = ?, ends_at = ? WHERE id = ?", [starts, ends, pr.id]);
      if (pr.type === 'product' && pr.product_id) {
        run('UPDATE products SET is_featured = 1, featured_until = ? WHERE id = ?', [ends, pr.product_id]);
      } else {
        run('UPDATE stores SET is_featured = 1, featured_until = ? WHERE id = ?', [ends, pr.store_id]);
      }
      run('INSERT INTO transactions(merchant_id,type,amount,ref_type,ref_id,note,created_at) VALUES(?,?,?,?,?,?,?)', [
        pr.merchant_id, 'promotion_fee', -round2(pr.amount), 'promotion', pr.id, `رسوم تمييز (${pr.days} يوم)`, starts,
      ]);
    });
    notify(merchant.user_id, 'تم تنشيط التمييز 🌟', `تمت الموافقة على تمييز ${pr.type === 'product' ? 'المنتج' : 'المتجر'} لمدة ${pr.days} يوم.`, 'promotion', '/merchant/promotions');
  } else {
    run("UPDATE promotions SET status = 'rejected' WHERE id = ?", [pr.id]);
    notify(merchant.user_id, 'طلب التمييز مرفوض', `السبب: ${req.body?.reason || 'مراجعة إدارية'}`, 'promotion', '/merchant/promotions');
  }
  log(req, 'promotion.' + (req.body?.action || 'unknown'), 'promotion', pr.id);
  res.json({ item: get('SELECT * FROM promotions WHERE id = ?', [pr.id]) });
});

router.get('/subscriptions', (req, res) => {
  res.json({ items: all('SELECT ss.*, m.store_name FROM store_subscriptions ss JOIN merchants m ON m.id = ss.merchant_id ORDER BY ss.id DESC') });
});

router.get('/services', (req, res) => {
  res.json({
    items: all('SELECT sr.*, m.store_name FROM service_requests sr JOIN merchants m ON m.id = sr.merchant_id ORDER BY sr.id DESC'),
    catalog: setting('merchant_services', []),
  });
});

router.put('/services/:id', (req, res) => {
  const sr = get('SELECT * FROM service_requests WHERE id = ?', [toNum(req.params.id)]);
  if (!sr) return bad(res, 404, 'الطلب غير موجود');
  const status = ['new', 'in_progress', 'done', 'rejected'].includes(req.body?.status) ? req.body.status : 'in_progress';
  run('UPDATE service_requests SET status = ?, note = ? WHERE id = ?', [status, req.body?.note || sr.note, sr.id]);
  const m = get('SELECT * FROM merchants WHERE id = ?', [sr.merchant_id]);
  notify(m.user_id, 'تحديث طلب الخدمة', `حالة طلب الخدمة: ${status}${req.body?.note ? ` — ${req.body.note}` : ''}`, 'service', '/merchant/services');
  res.json({ item: get('SELECT * FROM service_requests WHERE id = ?', [sr.id]) });
});

router.get('/wholesale', (req, res) => {
  res.json({ items: all('SELECT wr.*, u.name AS user_name, u.email AS user_email FROM wholesale_requests wr JOIN users u ON u.id = wr.user_id ORDER BY wr.id DESC') });
});

router.put('/wholesale/:id', (req, res) => {
  const wr = get('SELECT * FROM wholesale_requests WHERE id = ?', [toNum(req.params.id)]);
  if (!wr) return bad(res, 404, 'الطلب غير موجود');
  const status = ['new', 'contacted', 'quoted', 'closed'].includes(req.body?.status) ? req.body.status : 'contacted';
  run('UPDATE wholesale_requests SET status = ?, note = ? WHERE id = ?', [status, req.body?.note || wr.note, wr.id]);
  notify(wr.user_id, 'تحديث طلب الجملة', `حالة طلب "${wr.business_name}": ${status}${req.body?.note ? ` — ${req.body.note}` : ''}`, 'wholesale', '/account/wholesale');
  res.json({ item: get('SELECT * FROM wholesale_requests WHERE id = ?', [wr.id]) });
});

/* ================= Reports & exports ================= */

function reportData(from, to) {
  const params = [from, to];
  const sales = get('SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS gross, COALESCE(SUM(discount),0) AS discounts, COALESCE(SUM(delivery_fee),0) AS delivery_fees FROM orders WHERE created_at BETWEEN ? AND ?', params);
  const delivered = get("SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS total FROM orders WHERE status = 'delivered' AND created_at BETWEEN ? AND ?", params);
  const cancelled = get("SELECT COUNT(*) AS c FROM orders WHERE status = 'cancelled' AND created_at BETWEEN ? AND ?", params);
  const commissions = get("SELECT COALESCE(SUM(c.amount),0) AS total FROM commissions c JOIN sub_orders so ON so.id = c.sub_order_id JOIN orders o ON o.id = so.order_id WHERE o.created_at BETWEEN ? AND ?", params);
  const merchantNet = get("SELECT COALESCE(SUM(so.merchant_net),0) AS total FROM sub_orders so JOIN orders o ON o.id = so.order_id WHERE so.status = 'delivered' AND o.created_at BETWEEN ? AND ?", params);
  const deliveryRows = get("SELECT COUNT(*) AS c, COALESCE(SUM(so.delivery_fee),0) AS fees FROM sub_orders so JOIN orders o ON o.id = so.order_id WHERE so.status = 'delivered' AND o.created_at BETWEEN ? AND ?", params);
  const agentPayouts = round2(deliveryRows.c * Number(setting('agent_fee_per_order', 15)));
  const subs = get("SELECT COALESCE(SUM(price),0) AS total FROM store_subscriptions WHERE created_at BETWEEN ? AND ?", params);
  const promos = get("SELECT COALESCE(SUM(amount),0) AS total FROM promotions WHERE status = 'approved' AND created_at BETWEEN ? AND ?", params);
  const platformRevenue = round2(commissions.total + subs.total + promos.total + deliveryRows.fees - agentPayouts);
  const byCategory = all(
    `SELECT c.name AS category, COALESCE(SUM(oi.line_total),0) AS sales FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
     JOIN categories c ON c.id = p.category_id WHERE o.created_at BETWEEN ? AND ? GROUP BY c.id ORDER BY sales DESC`,
    params
  );
  const topStores = all(
    `SELECT s.name AS store, COALESCE(SUM(so.total),0) AS sales, COUNT(*) AS orders FROM sub_orders so JOIN stores s ON s.id = so.store_id JOIN orders o ON o.id = so.order_id
     WHERE so.status = 'delivered' AND o.created_at BETWEEN ? AND ? GROUP BY s.id ORDER BY sales DESC LIMIT 10`,
    params
  );
  return {
    from, to,
    totals: {
      orders: sales.orders || 0, gross_sales: round2(sales.gross), discounts: round2(sales.discounts), delivery_fees: round2(sales.delivery_fees),
      delivered_orders: delivered.orders || 0, delivered_sales: round2(delivered.total), cancelled_orders: cancelled.c || 0,
      commissions: round2(commissions.total), merchants_dues: round2(merchantNet.total), agent_payouts: agentPayouts,
      subscriptions: round2(subs.total), promotions: round2(promos.total), platform_revenue: platformRevenue,
    },
    by_category: byCategory,
    top_stores: topStores,
  };
}

router.get('/reports', (req, res) => {
  const to = req.query.to || now();
  const from = req.query.from || new Date(Date.now() - 30 * 864e5).toISOString();
  res.json(reportData(from, to));
});

router.get('/reports/export', (req, res) => {
  const to = req.query.to || now();
  const from = req.query.from || new Date(Date.now() - 30 * 864e5).toISOString();
  const data = reportData(from, to);
  const format = req.query.format === 'pdf' ? 'pdf' : 'csv';
  const rows = [
    ['المؤشر', 'القيمة'],
    ['الفترة', `${from.slice(0, 10)} إلى ${to.slice(0, 10)}`],
    ['إجمالي الطلبات', data.totals.orders],
    ['إجمالي المبيعات', data.totals.gross_sales],
    ['الطلبات المكتملة', data.totals.delivered_orders],
    ['مبيعات الطلبات المكتملة', data.totals.delivered_sales],
    ['الطلبات الملغاة', data.totals.cancelled_orders],
    ['إجمالي العمولات', data.totals.commissions],
    ['مستحقات التجار', data.totals.merchants_dues],
    ['رسوم التوصيل المحصلة', data.totals.delivery_fees],
    ['مستحقات مندوبي التوصيل', data.totals.agent_payouts],
    ['رسوم الاشتراكات', data.totals.subscriptions],
    ['رسوم التمييز والإعلانات', data.totals.promotions],
    ['الخصومات', data.totals.discounts],
    ['صافي إيرادات التطبيق', data.totals.platform_revenue],
    [],
    ['المبيعات حسب القسم', ''],
    ...data.by_category.map((c) => [c.category, round2(c.sales)]),
    [],
    ['أفضل المتاجر', ''],
    ...data.top_stores.map((s) => [s.store, `${round2(s.sales)} ج.م - ${s.orders} طلب`]),
  ];
  log(req, 'report.export', 'report', null, { format, from, to });
  if (format === 'pdf') {
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير جذور المالي</title>
<style>body{font-family:'Segoe UI',Tahoma,sans-serif;padding:24px;color:#1c2b20}h1{color:#174D2A}table{width:100%;border-collapse:collapse;margin-top:12px}td{border:1px solid #ddd;padding:8px}tr:nth-child(odd){background:#F7EBDD}@media print{button{display:none}}</style></head>
<body><h1>جذور – Jozour | التقرير المالي</h1><p>الفترة من ${from.slice(0, 10)} إلى ${to.slice(0, 10)}</p>
<button onclick="window.print()" style="padding:8px 16px;margin:8px 0;background:#174D2A;color:#fff;border:0;border-radius:8px">طباعة / حفظ PDF</button>
<table>${rows.map((r) => `<tr><td>${r[0] ?? ''}</td><td>${r[1] ?? ''}</td></tr>`).join('')}</table></body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  }
  const csvBody = '\uFEFF' + rows.map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="jozour-report-${from.slice(0, 10)}_${to.slice(0, 10)}.csv"`);
  res.send(csvBody);
});

/* ================= Audit log ================= */

router.get('/audit-logs', (req, res) => {
  res.json({
    items: all('SELECT a.*, u.name AS user_name FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 200'),
  });
});

export default router;
