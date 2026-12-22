import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { auth, requireApprovedMerchant } from '../auth.js';
import { audit, bad, bool, getSettings, notify, now, parseCSV, round2, setting, slugify, toNum } from '../utils.js';
import { cancelSubOrder, merchantCommissionRate, recalcOrderStatus } from '../orderService.js';

const router = Router();
router.use(auth(['merchant']));

function getMerchant(req) {
  return req.merchant || get('SELECT * FROM merchants WHERE user_id = ?', [req.user.id]);
}

function sanitizeImages(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((u) => String(u || '').trim())
    .filter((u) => /^https?:\/\//i.test(u) || /^\/uploads\/[A-Za-z0-9._-]+$/.test(u))
    .slice(0, 8);
}

function storePayload(merchant) {
  const store = get('SELECT * FROM stores WHERE merchant_id = ?', [merchant.id]);
  const category = merchant.main_category_id ? get('SELECT id, name, commission_rate FROM categories WHERE id = ?', [merchant.main_category_id]) : null;
  const zoneIds = store ? all('SELECT zone_id FROM store_zones WHERE store_id = ?', [store.id]).map((z) => z.zone_id) : [];
  return {
    merchant: {
      id: merchant.id,
      store_name: merchant.store_name,
      logo_url: merchant.logo_url,
      description: merchant.description,
      main_category_id: merchant.main_category_id,
      contact_phone: merchant.contact_phone,
      address: merchant.address,
      governorate: merchant.governorate,
      city: merchant.city,
      activity_proof: merchant.activity_proof,
      status: merchant.status,
      rejection_reason: merchant.rejection_reason,
      commission_rate: merchant.commission_rate,
    },
    store: store ? { ...store, zone_ids: zoneIds } : null,
    category,
  };
}

/* -------- Profile / onboarding (works even while pending) -------- */

router.get('/profile', (req, res) => {
  const merchant = getMerchant(req);
  if (!merchant) return bad(res, 404, 'لا يوجد حساب تاجر');
  res.json(storePayload(merchant));
});

router.put('/profile', (req, res) => {
  const merchant = getMerchant(req);
  if (!merchant) return bad(res, 404, 'لا يوجد حساب تاجر');
  if (merchant.status === 'suspended') return bad(res, 403, 'حساب المتجر موقوف، تواصل مع الإدارة');
  const b = req.body || {};
  const storeName = (b.store_name || merchant.store_name || '').trim();
  if (!storeName) return bad(res, 400, 'اسم المتجر مطلوب');
  const categoryId = toNum(b.main_category_id ?? merchant.main_category_id);
  const category = categoryId ? get('SELECT id FROM categories WHERE id = ?', [categoryId]) : null;
  if (!category) return bad(res, 400, 'اختر القسم الرئيسي للمتجر');
  tx(() => {
    run(
      `UPDATE merchants SET store_name=?, logo_url=?, description=?, main_category_id=?, contact_phone=?, address=?, governorate=?, city=?, activity_proof=?, status = CASE WHEN status IN ('rejected','pending') THEN 'pending' ELSE status END, rejection_reason = CASE WHEN status IN ('rejected','pending') THEN NULL ELSE rejection_reason END WHERE id = ?`,
      [storeName, b.logo_url || merchant.logo_url, b.description ?? merchant.description, categoryId, b.contact_phone ?? merchant.contact_phone,
        b.address ?? merchant.address, b.governorate ?? merchant.governorate, b.city ?? merchant.city, b.activity_proof ?? merchant.activity_proof, merchant.id]
    );
    const existing = get('SELECT * FROM stores WHERE merchant_id = ?', [merchant.id]);
    if (existing) {
      run('UPDATE stores SET name=?, logo_url=?, description=?, category_id=?, governorate=?, city=?, address=? WHERE id = ?', [
        storeName, b.logo_url || merchant.logo_url, b.description ?? merchant.description, categoryId,
        b.governorate ?? merchant.governorate, b.city ?? merchant.city, b.address ?? merchant.address, existing.id,
      ]);
    } else {
      let slug = slugify(storeName);
      if (get('SELECT id FROM stores WHERE slug = ?', [slug])) slug = `${slug}-${merchant.id}`;
      run('INSERT INTO stores(merchant_id,name,slug,logo_url,description,category_id,governorate,city,address,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [
        merchant.id, storeName, slug, b.logo_url || merchant.logo_url, b.description ?? merchant.description, categoryId,
        b.governorate ?? merchant.governorate, b.city ?? merchant.city, b.address ?? merchant.address, now(),
      ]);
    }
  });
  audit(req.user.id, 'merchant.profile_update', 'merchant', merchant.id);
  res.json(storePayload(getMerchant(req)));
});

/* -------- Everything below requires an approved merchant -------- */

router.use(requireApprovedMerchant);

function storeOf(req) {
  const store = get('SELECT * FROM stores WHERE merchant_id = ?', [req.merchant.id]);
  if (!store) throw new Error('no store');
  return store;
}

router.get('/dashboard', (req, res) => {
  const store = storeOf(req);
  const m = req.merchant;
  const delivered = get("SELECT COALESCE(SUM(total),0) AS sales, COALESCE(SUM(merchant_net),0) AS net, COALESCE(SUM(commission_amount),0) AS commission, COUNT(*) AS c FROM sub_orders WHERE store_id = ? AND status = 'delivered'", [store.id]);
  const counts = {
    new_orders: get("SELECT COUNT(*) AS c FROM sub_orders WHERE store_id = ? AND status = 'pending_merchant'", [store.id])?.c || 0,
    active_orders: get("SELECT COUNT(*) AS c FROM sub_orders WHERE store_id = ? AND status IN ('accepted','preparing','ready','out_for_delivery')", [store.id])?.c || 0,
    total_orders: get('SELECT COUNT(*) AS c FROM sub_orders WHERE store_id = ?', [store.id])?.c || 0,
    active_products: get("SELECT COUNT(*) AS c FROM products WHERE store_id = ? AND status = 'approved'", [store.id])?.c || 0,
    pending_products: get("SELECT COUNT(*) AS c FROM products WHERE store_id = ? AND status = 'pending'", [store.id])?.c || 0,
    low_stock: get("SELECT COUNT(*) AS c FROM products WHERE store_id = ? AND status = 'approved' AND stock <= ?", [store.id, setting('low_stock_threshold', 5)])?.c || 0,
  };
  const withdrawn = get("SELECT COALESCE(SUM(amount),0) AS s FROM withdrawal_requests WHERE merchant_id = ? AND status IN ('pending','approved','paid')", [m.id])?.s || 0;
  const balance = round2(delivered.net - withdrawn);
  const lastWeek = new Date(Date.now() - 7 * 864e5).toISOString();
  const weekly = get("SELECT COALESCE(SUM(total),0) AS sales, COUNT(*) AS c FROM sub_orders WHERE store_id = ? AND status = 'delivered' AND delivered_at >= ?", [store.id, lastWeek]);
  res.json({
    store: { id: store.id, name: store.name, logo_url: store.logo_url, rating_avg: store.rating_avg, rating_count: store.rating_count, is_featured: !!store.is_featured },
    sales_total: round2(delivered.sales),
    net_total: round2(delivered.net),
    commission_total: round2(delivered.commission),
    commission_rate: merchantCommissionRate(m, store.id),
    balance,
    withdrawn_total: round2(withdrawn),
    weekly_sales: round2(weekly.sales),
    weekly_orders: weekly.c,
    counts,
    subscription: get("SELECT * FROM store_subscriptions WHERE merchant_id = ? AND status = 'active' AND ends_at >= ? ORDER BY id DESC LIMIT 1", [m.id, now()]) || null,
  });
});

/* -------- Zones -------- */

router.get('/zones', (req, res) => {
  const store = storeOf(req);
  const zones = all('SELECT * FROM delivery_zones WHERE is_active = 1 ORDER BY governorate, city, area');
  const selected = all('SELECT zone_id FROM store_zones WHERE store_id = ?', [store.id]).map((z) => z.zone_id);
  res.json({ zones, selected });
});

router.put('/zones', (req, res) => {
  const store = storeOf(req);
  const ids = Array.isArray(req.body?.zone_ids) ? req.body.zone_ids.map((z) => toNum(z)).filter(Boolean) : [];
  tx(() => {
    run('DELETE FROM store_zones WHERE store_id = ?', [store.id]);
    for (const zid of ids) {
      if (get('SELECT id FROM delivery_zones WHERE id = ? AND is_active = 1', [zid])) {
        run('INSERT OR IGNORE INTO store_zones(store_id, zone_id) VALUES(?,?)', [store.id, zid]);
      }
    }
  });
  res.json({ selected: all('SELECT zone_id FROM store_zones WHERE store_id = ?', [store.id]).map((z) => z.zone_id) });
});

/* -------- Products -------- */

function productForEdit(productId, store) {
  const p = get('SELECT * FROM products WHERE id = ? AND store_id = ?', [productId, store.id]);
  if (!p) return null;
  return {
    ...p,
    images: all('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id', [p.id]).map((i) => i.url),
    variants: all('SELECT * FROM product_variants WHERE product_id = ? ORDER BY sort, id', [p.id]),
    colors: parseCSV(p.colors),
    sizes: parseCSV(p.sizes),
  };
}

router.get('/products', (req, res) => {
  const store = storeOf(req);
  const rows = all('SELECT id FROM products WHERE store_id = ? ORDER BY id DESC', [store.id]);
  res.json({ items: rows.map((r) => productForEdit(r.id, store)) });
});

router.get('/products/:id', (req, res) => {
  const store = storeOf(req);
  const item = productForEdit(toNum(req.params.id), store);
  if (!item) return bad(res, 404, 'المنتج غير موجود');
  res.json({ item });
});

function parseProductBody(b, store, existing = null) {
  const name = String(b.name || existing?.name || '').trim();
  if (!name) return { error: 'اسم المنتج مطلوب' };
  const price = round2(toNum(b.price ?? existing?.price, -1));
  if (!(price >= 0)) return { error: 'أدخل سعرًا صحيحًا' };
  const stock = Math.max(0, Math.floor(toNum(b.stock ?? existing?.stock, 0)));
  const catId = toNum(b.category_id ?? existing?.category_id);
  const category = catId ? get('SELECT id FROM categories WHERE id = ?', [catId]) : null;
  if (!category) return { error: 'اختر القسم الرئيسي' };
  const subId = b.subcategory_id !== undefined ? toNum(b.subcategory_id) || null : existing?.subcategory_id || null;
  if (subId && !get('SELECT id FROM subcategories WHERE id = ? AND category_id = ?', [subId, catId])) return { error: 'التصنيف الفرعي لا ينتمي للقسم المختار' };
  let discount = b.discount_price === '' || b.discount_price == null ? null : round2(toNum(b.discount_price, 0));
  if (discount != null && discount > 0 && discount >= price) return { error: 'سعر العرض يجب أن يكون أقل من السعر الأصلي' };
  if (discount != null && discount <= 0) discount = null;
  const images = b.images !== undefined ? sanitizeImages(b.images) : existing ? all('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id', [existing.id]).map((i) => i.url) : [];
  if (!images.length) return { error: 'أضف صورة واحدة على الأقل للمنتج' };
  const variants = Array.isArray(b.variants) ? b.variants : existing ? all('SELECT label, price, stock, kind FROM product_variants WHERE product_id = ? ORDER BY sort, id', [existing.id]) : [];
  const cleanVariants = variants
    .filter((v) => String(v.label || '').trim() && toNum(v.price, -1) >= 0)
    .slice(0, 12)
    .map((v, i) => ({ label: String(v.label).trim(), price: round2(toNum(v.price)), stock: Math.max(0, Math.floor(toNum(v.stock, 0))), kind: v.kind === 'size' ? 'size' : 'weight', sort: i }));
  return {
    data: {
      name,
      description: b.description ?? existing?.description ?? null,
      category_id: catId,
      subcategory_id: subId,
      price,
      discount_price: discount,
      unit_label: String(b.unit_label || existing?.unit_label || 'كجم').trim(),
      stock,
      origin: b.origin ?? existing?.origin ?? null,
      brand: b.brand ?? existing?.brand ?? null,
      packaging: b.packaging ?? existing?.packaging ?? null,
      production_date: b.production_date ?? existing?.production_date ?? null,
      expiry_date: b.expiry_date ?? existing?.expiry_date ?? null,
      is_cold_chain: b.is_cold_chain !== undefined ? bool(b.is_cold_chain) : existing?.is_cold_chain ?? 0,
      fish_state: b.fish_state ?? existing?.fish_state ?? null,
      cleaned_option: b.cleaned_option !== undefined ? bool(b.cleaned_option) : existing?.cleaned_option ?? 0,
      cutting_available: b.cutting_available !== undefined ? bool(b.cutting_available) : existing?.cutting_available ?? 0,
      catch_source: b.catch_source ?? existing?.catch_source ?? null,
      available_hours: b.available_hours ?? existing?.available_hours ?? null,
      is_made_to_order: b.is_made_to_order !== undefined ? bool(b.is_made_to_order) : existing?.is_made_to_order ?? 0,
      prep_days: b.prep_days !== undefined ? toNum(b.prep_days) || null : existing?.prep_days ?? null,
      colors: b.colors !== undefined ? (Array.isArray(b.colors) ? b.colors.join(',') : b.colors) : existing?.colors ?? null,
      sizes: b.sizes !== undefined ? (Array.isArray(b.sizes) ? b.sizes.join(',') : b.sizes) : existing?.sizes ?? null,
    },
    images,
    variants: cleanVariants,
  };
}

router.post('/products', (req, res) => {
  const store = storeOf(req);
  const parsed = parseProductBody(req.body || {}, store);
  if (parsed.error) return bad(res, 400, parsed.error);
  const autoApprove = setting('auto_approve_products', false);
  const ts = now();
  const id = tx(() => {
    const d = parsed.data;
    const r = run(
      `INSERT INTO products(store_id,category_id,subcategory_id,name,description,price,discount_price,unit_label,stock,origin,brand,packaging,production_date,expiry_date,
        is_cold_chain,fish_state,cleaned_option,cutting_available,catch_source,available_hours,is_made_to_order,prep_days,colors,sizes,status,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [store.id, d.category_id, d.subcategory_id, d.name, d.description, d.price, d.discount_price, d.unit_label, d.stock, d.origin, d.brand, d.packaging,
        d.production_date, d.expiry_date, d.is_cold_chain, d.fish_state, d.cleaned_option, d.cutting_available, d.catch_source, d.available_hours, d.is_made_to_order,
        d.prep_days, d.colors, d.sizes, autoApprove ? 'approved' : 'pending', ts, ts]
    );
    parsed.images.forEach((url, i) => run('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,?)', [r.lastInsertRowid, url, i]));
    parsed.variants.forEach((v) => run('INSERT INTO product_variants(product_id,label,price,stock,kind,sort) VALUES(?,?,?,?,?,?)', [r.lastInsertRowid, v.label, v.price, v.stock, v.kind, v.sort]));
    return r.lastInsertRowid;
  });
  if (autoApprove) audit(req.user.id, 'product.created', 'product', id);
  else {
    for (const admin of all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")) {
      notify(admin.id, 'منتج جديد بانتظار المراجعة', `التاجر أضاف منتج "${parsed.data.name}" وهو بانتظار الموافقة.`, 'product', '/admin/products');
    }
  }
  res.status(201).json({ item: productForEdit(id, store), message: autoApprove ? 'تم نشر المنتج' : 'تم إرسال المنتج للمراجعة من الإدارة' });
});

router.put('/products/:id', (req, res) => {
  const store = storeOf(req);
  const existing = get('SELECT * FROM products WHERE id = ? AND store_id = ?', [toNum(req.params.id), store.id]);
  if (!existing) return bad(res, 404, 'المنتج غير موجود أو لا يخص متجرك');
  if (existing.status === 'disabled') return bad(res, 403, 'المنتج موقوف من الإدارة ولا يمكن تعديله');
  const parsed = parseProductBody(req.body || {}, store, existing);
  if (parsed.error) return bad(res, 400, parsed.error);
  tx(() => {
    const d = parsed.data;
    run(
      `UPDATE products SET category_id=?, subcategory_id=?, name=?, description=?, price=?, discount_price=?, unit_label=?, stock=?, origin=?, brand=?, packaging=?,
        production_date=?, expiry_date=?, is_cold_chain=?, fish_state=?, cleaned_option=?, cutting_available=?, catch_source=?, available_hours=?,
        is_made_to_order=?, prep_days=?, colors=?, sizes=?, updated_at=? WHERE id = ?`,
      [d.category_id, d.subcategory_id, d.name, d.description, d.price, d.discount_price, d.unit_label, d.stock, d.origin, d.brand, d.packaging,
        d.production_date, d.expiry_date, d.is_cold_chain, d.fish_state, d.cleaned_option, d.cutting_available, d.catch_source, d.available_hours,
        d.is_made_to_order, d.prep_days, d.colors, d.sizes, now(), existing.id]
    );
    run('DELETE FROM product_images WHERE product_id = ?', [existing.id]);
    parsed.images.forEach((url, i) => run('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,?)', [existing.id, url, i]));
    run('DELETE FROM product_variants WHERE product_id = ?', [existing.id]);
    parsed.variants.forEach((v) => run('INSERT INTO product_variants(product_id,label,price,stock,kind,sort) VALUES(?,?,?,?,?,?)', [existing.id, v.label, v.price, v.stock, v.kind, v.sort]));
  });
  res.json({ item: productForEdit(existing.id, store), message: 'تم تحديث المنتج' });
});

router.delete('/products/:id', (req, res) => {
  const store = storeOf(req);
  const existing = get('SELECT id FROM products WHERE id = ? AND store_id = ?', [toNum(req.params.id), store.id]);
  if (!existing) return bad(res, 404, 'المنتج غير موجود');
  const ordered = get('SELECT 1 AS x FROM order_items WHERE product_id = ?', [existing.id]);
  if (ordered) {
    run("UPDATE products SET status = 'disabled', updated_at = ? WHERE id = ?", [now(), existing.id]);
    return res.json({ ok: true, archived: true, message: 'المنتج له طلبات سابقة، تم إيقاف عرضه بدل حذفه' });
  }
  run('DELETE FROM products WHERE id = ?', [existing.id]);
  res.json({ ok: true, message: 'تم حذف المنتج' });
});

/* -------- Orders -------- */

function subOrderView(so) {
  return {
    ...so,
    is_cold_chain: !!so.is_cold_chain,
    items: all('SELECT * FROM order_items WHERE sub_order_id = ? ORDER BY id', [so.id]),
  };
}

router.get('/orders', (req, res) => {
  const store = storeOf(req);
  const status = req.query.status ? String(req.query.status) : null;
  const params = [store.id];
  let where = 'so.store_id = ?';
  if (status && status !== 'all') {
    where += ' AND so.status = ?';
    params.push(status);
  }
  const rows = all(
    `SELECT so.*, o.code AS order_code, o.customer_name, o.phone AS customer_phone, o.governorate, o.city, o.area,
            da.name AS agent_name, da.phone AS agent_phone
     FROM sub_orders so JOIN orders o ON o.id = so.order_id
     LEFT JOIN delivery_agents da ON da.id = so.delivery_agent_id
     WHERE ${where} ORDER BY so.id DESC LIMIT 200`,
    params
  );
  res.json({ items: rows.map(subOrderView) });
});

router.get('/orders/:id', (req, res) => {
  const store = storeOf(req);
  const so = get(
    `SELECT so.*, o.code AS order_code, o.customer_name, o.phone AS customer_phone, o.governorate, o.city, o.area, o.details, o.notes, o.created_at AS order_created_at
     FROM sub_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ? AND so.store_id = ?`,
    [toNum(req.params.id), store.id]
  );
  if (!so) return bad(res, 404, 'الطلب غير موجود أو لا يخص متجرك');
  res.json({ item: subOrderView(so) });
});

function transitionSubOrder(req, res, action) {
  const store = storeOf(req);
  const so = get(
    `SELECT so.*, o.code AS order_code, o.user_id AS customer_user_id FROM sub_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = ? AND so.store_id = ?`,
    [toNum(req.params.id), store.id]
  );
  if (!so) return bad(res, 404, 'الطلب غير موجود أو لا يخص متجرك');
  const ts = now();
  let message = '';
  if (action === 'accept') {
    if (so.status !== 'pending_merchant') return bad(res, 400, 'لا يمكن قبول الطلب في حالته الحالية');
    run("UPDATE sub_orders SET status = 'accepted', accepted_at = ?, rejection_reason = NULL WHERE id = ?", [ts, so.id]);
    message = 'تم قبول الطلب';
  } else if (action === 'reject') {
    if (so.status !== 'pending_merchant') return bad(res, 400, 'لا يمكن رفض الطلب بعد قبوله، تواصل مع الدعم');
    const reason = String(req.body?.reason || '').trim() || 'عذر التاجر — المنتج غير متوفر';
    tx(() => {
      const items = all('SELECT * FROM order_items WHERE sub_order_id = ?', [so.id]);
      for (const it of items) {
        if (it.variant_id) run('UPDATE product_variants SET stock = stock + ? WHERE id = ?', [it.qty, it.variant_id]);
        else run('UPDATE products SET stock = stock + ? WHERE id = ?', [it.qty, it.product_id]);
      }
      run("UPDATE sub_orders SET status = 'rejected', rejection_reason = ?, cancelled_at = ? WHERE id = ?", [reason, ts, so.id]);
      recalcOrderStatus(so.order_id);
    });
    message = 'تم رفض الطلب وإعادة الكميات للمخزون';
  } else if (action === 'preparing') {
    if (so.status !== 'accepted') return bad(res, 400, 'يجب قبول الطلب أولًا');
    run("UPDATE sub_orders SET status = 'preparing' WHERE id = ?", [so.id]);
    message = 'جاري تجهيز الطلب';
  } else if (action === 'ready') {
    if (!['accepted', 'preparing'].includes(so.status)) return bad(res, 400, 'لا يمكن تعليم الطلب كجاهز في حالته الحالية');
    run("UPDATE sub_orders SET status = 'ready', ready_at = ? WHERE id = ?", [ts, so.id]);
    message = 'الطلب جاهز للاستلام من المندوب';
  }
  if (action !== 'reject') recalcOrderStatus(so.order_id);
  const labels = {
    accept: ['تم قبول طلبك ✅', `التاجر "${store.name}" قبل طلبك ${so.order_code} وبدأ تجهيزه.`],
    reject: ['تم رفض جزء من طلبك', `التاجر "${store.name}" لم يتمكن من تنفيذ جزء من الطلب ${so.order_code}. السبب: ${req.body?.reason || 'غير متوفر'}`],
    preparing: ['جاري تجهيز طلبك', `التاجر "${store.name}" يعمل على تجهيز طلبك ${so.order_code}.`],
    ready: ['طلبك جاهز للاستلام', `طلبك ${so.order_code} من "${store.name}" جاهز وسيتم إسناده لمندوب التوصيل.`],
  };
  notify(so.customer_user_id, labels[action][0], labels[action][1], 'order', `/orders/${so.order_id}`);
  res.json({ item: subOrderView(get('SELECT * FROM sub_orders WHERE id = ?', [so.id])), message });
}

router.post('/orders/:id/accept', (req, res) => transitionSubOrder(req, res, 'accept'));
router.post('/orders/:id/reject', (req, res) => transitionSubOrder(req, res, 'reject'));
router.post('/orders/:id/preparing', (req, res) => transitionSubOrder(req, res, 'preparing'));
router.post('/orders/:id/ready', (req, res) => transitionSubOrder(req, res, 'ready'));

/* -------- Reviews -------- */

router.get('/reviews', (req, res) => {
  const store = storeOf(req);
  const items = all(
    `SELECT r.*, p.name AS product_name, u.name AS customer_name FROM product_reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id
     WHERE p.store_id = ? ORDER BY r.id DESC LIMIT 100`,
    [store.id]
  );
  res.json({ items });
});

/* -------- Finance -------- */

function merchantFinance(merchantId) {
  const totals = get(
    `SELECT COALESCE(SUM(commission_amount),0) AS commissions, COALESCE(SUM(merchant_net),0) AS net, COALESCE(SUM(total),0) AS gross
     FROM sub_orders WHERE merchant_id = ? AND status = 'delivered'`,
    [merchantId]
  );
  const withdrawn = get("SELECT COALESCE(SUM(amount),0) AS s FROM withdrawal_requests WHERE merchant_id = ? AND status IN ('pending','approved','paid')", [merchantId])?.s || 0;
  return {
    gross_sales: round2(totals.gross),
    commissions: round2(totals.commissions),
    net_earnings: round2(totals.net),
    withdrawn_total: round2(withdrawn),
    available_balance: round2(totals.net - withdrawn),
  };
}

router.get('/finance', (req, res) => {
  const m = req.merchant;
  const commissions = all(
    `SELECT c.*, so.created_at AS delivered_at, s.name AS store_name FROM commissions c JOIN sub_orders so ON so.id = c.sub_order_id JOIN stores s ON s.id = c.store_id
     WHERE c.merchant_id = ? ORDER BY c.id DESC LIMIT 100`,
    [m.id]
  );
  res.json({
    summary: merchantFinance(m.id),
    transactions: all('SELECT * FROM transactions WHERE merchant_id = ? ORDER BY id DESC LIMIT 100', [m.id]),
    commissions,
    withdrawals: all('SELECT * FROM withdrawal_requests WHERE merchant_id = ? ORDER BY id DESC', [m.id]),
    min_withdrawal: Number(setting('min_withdrawal', 200)),
  });
});

router.post('/withdrawals', (req, res) => {
  const m = req.merchant;
  const amount = round2(toNum(req.body?.amount, 0));
  const min = Number(setting('min_withdrawal', 200));
  const summary = merchantFinance(m.id);
  if (amount < min) return bad(res, 400, `الحد الأدنى للسحب ${min} ج.م`);
  if (amount > summary.available_balance) return bad(res, 400, `الرصيد المتاح للسحب ${summary.available_balance} ج.م فقط`);
  const r = run('INSERT INTO withdrawal_requests(merchant_id,amount,status,note,created_at) VALUES(?,?,?,?,?)', [m.id, amount, 'pending', req.body?.note || null, now()]);
  for (const admin of all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")) {
    notify(admin.id, 'طلب سحب مستحقات جديد', `التاجر "${m.store_name}" يطلب سحب ${amount} ج.م.`, 'finance', '/admin/finance');
  }
  audit(req.user.id, 'withdrawal.request', 'withdrawal', r.lastInsertRowid, { amount });
  res.status(201).json({ item: get('SELECT * FROM withdrawal_requests WHERE id = ?', [r.lastInsertRowid]), summary: merchantFinance(m.id) });
});

/* -------- Reports -------- */

router.get('/reports', (req, res) => {
  const store = storeOf(req);
  const since = new Date(Date.now() - 29 * 864e5).toISOString();
  const daily = all(
    `SELECT substr(delivered_at,1,10) AS day, COALESCE(SUM(total),0) AS sales, COALESCE(SUM(merchant_net),0) AS net, COUNT(*) AS orders
     FROM sub_orders WHERE store_id = ? AND status = 'delivered' AND delivered_at >= ? GROUP BY day ORDER BY day`,
    [store.id, since]
  );
  const weekly = all(
    `SELECT substr(delivered_at,1,10) AS day, COALESCE(SUM(total),0) AS sales, COUNT(*) AS orders
     FROM sub_orders WHERE store_id = ? AND status = 'delivered' AND delivered_at >= ? GROUP BY strftime('%Y-%W', delivered_at) ORDER BY day`,
    [store.id, new Date(Date.now() - 56 * 864e5).toISOString()]
  );
  const monthly = all(
    `SELECT substr(delivered_at,1,7) AS month, COALESCE(SUM(total),0) AS sales, COALESCE(SUM(merchant_net),0) AS net, COUNT(*) AS orders
     FROM sub_orders WHERE store_id = ? AND status = 'delivered' GROUP BY month ORDER BY month DESC LIMIT 6`,
    [store.id]
  );
  const topProducts = all(
    `SELECT oi.product_name, SUM(oi.qty) AS qty, SUM(oi.line_total) AS sales FROM order_items oi JOIN sub_orders so ON so.id = oi.sub_order_id
     WHERE so.store_id = ? AND so.status = 'delivered' GROUP BY oi.product_id, oi.product_name ORDER BY qty DESC LIMIT 10`,
    [store.id]
  );
  res.json({ daily, weekly, monthly, top_products: topProducts, finance: merchantFinance(req.merchant.id) });
});

/* -------- Custom requests -------- */

router.get('/custom', (req, res) => {
  const m = req.merchant;
  const items = all(
    `SELECT cr.*, p.name AS product_name, u.name AS customer_name, u.phone AS customer_phone FROM custom_requests cr
     JOIN products p ON p.id = cr.product_id JOIN users u ON u.id = cr.user_id
     JOIN stores s ON s.id = cr.store_id WHERE s.merchant_id = ? ORDER BY cr.id DESC`,
    [m.id]
  );
  res.json({ items });
});

router.post('/custom/:id/offer', (req, res) => {
  const m = req.merchant;
  const cr = get('SELECT cr.* FROM custom_requests cr JOIN stores s ON s.id = cr.store_id WHERE cr.id = ? AND s.merchant_id = ?', [toNum(req.params.id), m.id]);
  if (!cr) return bad(res, 404, 'الطلب غير موجود');
  if (cr.status !== 'requested') return bad(res, 400, 'تم إرسال عرض سعر لهذا الطلب بالفعل');
  const price = round2(toNum(req.body?.offer_price, 0));
  const days = Math.max(1, toNum(req.body?.prep_days, 1));
  if (!(price > 0)) return bad(res, 400, 'أدخل سعرًا صحيحًا للعرض');
  run("UPDATE custom_requests SET status = 'offer_sent', offer_price = ?, prep_days = ?, merchant_note = ?, updated_at = ? WHERE id = ?", [
    price, days, req.body?.merchant_note || null, now(), cr.id,
  ]);
  notify(cr.user_id, 'وصلك عرض سعر لطلب التصميم الخاص', `التاجر حدد ${price} ج.م ومدة تنفيذ ${days} يوم. راجع العرض ووافق أو ارفض.`, 'custom', '/account/custom');
  res.json({ item: get('SELECT * FROM custom_requests WHERE id = ?', [cr.id]) });
});

router.post('/custom/:id/status', (req, res) => {
  const m = req.merchant;
  const cr = get('SELECT cr.* FROM custom_requests cr JOIN stores s ON s.id = cr.store_id WHERE cr.id = ? AND s.merchant_id = ?', [toNum(req.params.id), m.id]);
  if (!cr) return bad(res, 404, 'الطلب غير موجود');
  const target = req.body?.status;
  const allowed = { accepted: ['in_production'], in_production: ['completed'] };
  if (!allowed[cr.status]?.includes(target)) return bad(res, 400, 'تحديث غير مسموح في الحالة الحالية');
  run('UPDATE custom_requests SET status = ?, updated_at = ? WHERE id = ?', [target, now(), cr.id]);
  notify(cr.user_id, target === 'in_production' ? 'بدأ تنفيذ طلبك الخاص' : 'طلبك الخاص جاهز', `حالة طلب التصميم الخاص: ${target === 'in_production' ? 'قيد التنفيذ' : 'مكتمل'}`, 'custom', '/account/custom');
  res.json({ item: get('SELECT * FROM custom_requests WHERE id = ?', [cr.id]) });
});

/* -------- Promotions, subscriptions, services -------- */

router.get('/promotions', (req, res) => {
  const m = req.merchant;
  res.json({
    items: all(
      `SELECT pr.*, p.name AS product_name FROM promotions pr LEFT JOIN products p ON p.id = pr.product_id WHERE pr.merchant_id = ? ORDER BY pr.id DESC`,
      [m.id]
    ),
    prices: { product_per_day: Number(setting('featured_product_price_per_day', 30)), store_per_day: Number(setting('featured_store_price_per_day', 100)) },
    plans: setting('subscription_plans', []),
  });
});

router.post('/promotions', (req, res) => {
  const store = storeOf(req);
  const type = req.body?.type === 'store' ? 'store' : 'product';
  const days = Math.min(30, Math.max(1, toNum(req.body?.days, 7)));
  const productId = type === 'product' ? toNum(req.body?.product_id) : null;
  if (type === 'product' && !get('SELECT id FROM products WHERE id = ? AND store_id = ?', [productId, store.id])) return bad(res, 400, 'اختر منتجًا من متجرك');
  const price = type === 'product' ? Number(setting('featured_product_price_per_day', 30)) : Number(setting('featured_store_price_per_day', 100));
  const amount = round2(price * days);
  const r = run('INSERT INTO promotions(merchant_id,store_id,product_id,type,days,amount,status,created_at) VALUES(?,?,?,?,?,?,?,?)', [
    req.merchant.id, store.id, productId, type, days, amount, 'pending', now(),
  ]);
  for (const admin of all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")) {
    notify(admin.id, 'طلب تمييز منتج/متجر', `التاجر "${req.merchant.store_name}" طلب تمييز ${type === 'product' ? 'منتج' : 'المتجر'} لمدة ${days} يوم بقيمة ${amount} ج.م.`, 'promotion', '/admin/promotions');
  }
  res.status(201).json({ item: get('SELECT * FROM promotions WHERE id = ?', [r.lastInsertRowid]) });
});

router.post('/subscriptions', (req, res) => {
  const store = storeOf(req);
  const plans = setting('subscription_plans', []);
  const plan = plans.find((p) => p.key === req.body?.plan);
  if (!plan) return bad(res, 400, 'اختر باقة اشتراك صحيحة');
  const starts = now();
  const ends = new Date(Date.now() + plan.days * 864e5).toISOString();
  const r = run('INSERT INTO store_subscriptions(merchant_id,store_id,plan,price,starts_at,ends_at,status,created_at) VALUES(?,?,?,?,?,?,?,?)', [
    req.merchant.id, store.id, plan.key, plan.price, starts, ends, 'active', starts,
  ]);
  run('INSERT INTO transactions(merchant_id,type,amount,ref_type,ref_id,note,created_at) VALUES(?,?,?,?,?,?,?)', [
    req.merchant.id, 'subscription_fee', -plan.price, 'subscription', r.lastInsertRowid, `اشتراك ${plan.name}`, starts,
  ]);
  res.status(201).json({ item: get('SELECT * FROM store_subscriptions WHERE id = ?', [r.lastInsertRowid]) });
});

router.post('/service-requests', (req, res) => {
  const types = ['photography', 'packaging', 'marketing'];
  const serviceType = types.includes(req.body?.service_type) ? req.body.service_type : null;
  if (!serviceType) return bad(res, 400, 'اختر الخدمة المطلوبة');
  const r = run('INSERT INTO service_requests(merchant_id,service_type,notes,status,created_at) VALUES(?,?,?,?,?)', [
    req.merchant.id, serviceType, req.body?.notes || null, 'new', now(),
  ]);
  for (const admin of all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")) {
    notify(admin.id, 'طلب خدمة من تاجر', `التاجر "${req.merchant.store_name}" طلب خدمة ${serviceType}.`, 'service', '/admin/services');
  }
  res.status(201).json({ item: get('SELECT * FROM service_requests WHERE id = ?', [r.lastInsertRowid]) });
});

router.get('/service-requests', (req, res) => {
  res.json({
    items: all('SELECT * FROM service_requests WHERE merchant_id = ? ORDER BY id DESC', [req.merchant.id]),
    services: setting('merchant_services', []),
  });
});

export default router;
