import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { auth } from '../auth.js';
import { audit, bad, bool, getSettings, notify, now, parseCSV, round2, setting, toNum } from '../utils.js';
import { cancelSubOrder, recalcOrderStatus } from '../orderService.js';

const router = Router();
router.use(auth());

function cartDetailed(userId) {
  const rows = all(
    `SELECT ci.id, ci.qty, ci.product_id, ci.variant_id, ci.options, p.name AS product_name, p.price, p.discount_price, p.unit_label,
            p.stock AS product_stock, p.status AS product_status, p.store_id, p.category_id, p.is_cold_chain,
            s.name AS store_name, s.logo_url AS store_logo, s.is_active AS store_active,
            m.status AS merchant_status, c.name AS category_name, c.slug AS category_slug,
            v.label AS variant_label, v.price AS variant_price, v.stock AS variant_stock
     FROM cart_items ci
     JOIN carts ct ON ct.id = ci.cart_id
     JOIN products p ON p.id = ci.product_id
     JOIN stores s ON s.id = p.store_id
     JOIN merchants m ON m.id = s.merchant_id
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN product_variants v ON v.id = ci.variant_id
     WHERE ct.user_id = ?
     ORDER BY s.name, ci.id`,
    [userId]
  );
  const items = rows.map((r) => {
    const base = r.discount_price != null && r.discount_price < r.price ? r.discount_price : r.price;
    const unitPrice = round2(r.variant_price != null ? r.variant_price : base);
    const unitCompare = r.variant_price != null ? round2(r.price) : round2(r.price);
    const availableStock = r.variant_id ? r.variant_stock : r.product_stock;
    const available =
      r.product_status === 'approved' && r.store_active === 1 && r.merchant_status === 'approved' && availableStock >= r.qty;
    const opts = r.options ? JSON.parse(r.options) : {};
    return {
      id: r.id,
      product_id: r.product_id,
      variant_id: r.variant_id,
      variant_label: r.variant_label,
      qty: r.qty,
      unit_price: unitPrice,
      list_price: unitCompare,
      unit_label: r.unit_label,
      line_total: round2(unitPrice * r.qty),
      options: opts,
      options_label: [opts.size && `مقاس: ${opts.size}`, opts.color && `لون: ${opts.color}`].filter(Boolean).join(' / ') || null,
      product_name: r.product_name,
      store_id: r.store_id,
      store_name: r.store_name,
      store_logo: r.store_logo,
      category_slug: r.category_slug,
      category_name: r.category_name,
      is_cold_chain: !!r.is_cold_chain,
      available_stock: availableStock,
      available,
      image: get('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id LIMIT 1', [r.product_id])?.url || null,
    };
  });
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.store_id)) {
      groups.set(item.store_id, { store_id: item.store_id, store_name: item.store_name, store_logo: item.store_logo, items: [], subtotal: 0 });
    }
    const g = groups.get(item.store_id);
    g.items.push(item);
    g.subtotal = round2(g.subtotal + item.line_total);
  }
  const subtotal = round2(items.reduce((s, i) => s + i.line_total, 0));
  return {
    items,
    groups: [...groups.values()],
    subtotal,
    count: items.reduce((s, i) => s + i.qty, 0),
    hasUnavailable: items.some((i) => !i.available),
  };
}

export function evaluateCoupon(code, subtotal) {
  const c = get('SELECT * FROM coupons WHERE upper(code) = upper(?) AND is_active = 1', [String(code || '').trim()]);
  if (!c) return { error: 'كود الخصم غير صحيح أو غير فعال' };
  const ts = now();
  if (c.starts_at && c.starts_at > ts) return { error: 'كود الخصم لم يبدأ بعد' };
  if (c.ends_at && c.ends_at < ts) return { error: 'انتهت صلاحية كود الخصم' };
  if (c.usage_limit != null && c.used_count >= c.usage_limit) return { error: 'تم استهلاك الحد الأقصى لاستخدام الكود' };
  if (subtotal < c.min_order) return { error: `الحد الأدنى للطلب لاستخدام الكود ${c.min_order} ج.م` };
  let discount = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value;
  if (c.type === 'percent' && c.max_discount) discount = Math.min(discount, c.max_discount);
  discount = Math.min(discount, subtotal);
  return { coupon: c, discount: round2(discount) };
}

/* ---------------- Cart ---------------- */

router.get('/cart', (req, res) => {
  res.json(cartDetailed(req.user.id));
});

router.post('/cart/items', (req, res) => {
  const { product_id: productId, variant_id: variantId, qty, options } = req.body || {};
  const q = Math.max(1, toNum(qty, 1));
  const product = get(
    `SELECT p.*, s.is_active AS store_active, m.status AS merchant_status FROM products p JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id WHERE p.id = ?`,
    [toNum(productId)]
  );
  if (!product || product.status !== 'approved' || !product.store_active || product.merchant_status !== 'approved') {
    return bad(res, 404, 'المنتج غير متاح للشراء حاليًا');
  }
  let variant = null;
  if (variantId) {
    variant = get('SELECT * FROM product_variants WHERE id = ? AND product_id = ?', [toNum(variantId), product.id]);
    if (!variant) return bad(res, 400, 'الوزن أو الحجم المحدد غير متاح');
  }
  const stock = variant ? variant.stock : product.stock;
  if (stock < 1) return bad(res, 400, 'نفد المخزون من هذا المنتج حاليًا');
  const optsJson = options && (options.size || options.color) ? JSON.stringify({ size: options.size || null, color: options.color || null }) : null;
  let cart = get('SELECT * FROM carts WHERE user_id = ?', [req.user.id]);
  if (!cart) {
    const r = run('INSERT INTO carts(user_id, created_at) VALUES(?,?)', [req.user.id, now()]);
    cart = { id: r.lastInsertRowid };
  }
  const existing = get(
    `SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ? AND COALESCE(variant_id,0) = COALESCE(?,0) AND COALESCE(options,'') = COALESCE(?, '')`,
    [cart.id, product.id, variantId ? toNum(variantId) : null, optsJson]
  );
  const nextQty = (existing?.qty || 0) + q;
  if (nextQty > stock) return bad(res, 400, `الكمية المتاحة ${stock} فقط`, { available_stock: stock });
  if (existing) {
    run('UPDATE cart_items SET qty = ? WHERE id = ?', [nextQty, existing.id]);
  } else {
    run('INSERT INTO cart_items(cart_id, product_id, variant_id, qty, options, added_at) VALUES(?,?,?,?,?,?)', [
      cart.id, product.id, variantId ? toNum(variantId) : null, q, optsJson, now(),
    ]);
  }
  res.status(201).json(cartDetailed(req.user.id));
});

router.patch('/cart/items/:id', (req, res) => {
  const item = get(
    `SELECT ci.*, p.stock AS product_stock, v.stock AS variant_stock FROM cart_items ci JOIN carts ct ON ct.id = ci.cart_id
     JOIN products p ON p.id = ci.product_id LEFT JOIN product_variants v ON v.id = ci.variant_id WHERE ci.id = ? AND ct.user_id = ?`,
    [toNum(req.params.id), req.user.id]
  );
  if (!item) return bad(res, 404, 'المنتج غير موجود في السلة');
  const qty = toNum(req.body?.qty, 0);
  if (qty <= 0) {
    run('DELETE FROM cart_items WHERE id = ?', [item.id]);
    return res.json(cartDetailed(req.user.id));
  }
  const stock = item.variant_id ? item.variant_stock : item.product_stock;
  if (qty > stock) return bad(res, 400, `الكمية المتاحة ${stock} فقط`, { available_stock: stock });
  run('UPDATE cart_items SET qty = ? WHERE id = ?', [qty, item.id]);
  res.json(cartDetailed(req.user.id));
});

router.delete('/cart/items/:id', (req, res) => {
  const item = get('SELECT ci.id FROM cart_items ci JOIN carts ct ON ct.id = ci.cart_id WHERE ci.id = ? AND ct.user_id = ?', [toNum(req.params.id), req.user.id]);
  if (!item) return bad(res, 404, 'المنتج غير موجود في السلة');
  run('DELETE FROM cart_items WHERE id = ?', [item.id]);
  res.json(cartDetailed(req.user.id));
});

router.delete('/cart', (req, res) => {
  const cart = get('SELECT id FROM carts WHERE user_id = ?', [req.user.id]);
  if (cart) run('DELETE FROM cart_items WHERE cart_id = ?', [cart.id]);
  res.json(cartDetailed(req.user.id));
});

/* ---------------- Favorites ---------------- */

router.get('/favorites', (req, res) => {
  const rows = all(
    `SELECT p.*, s.name AS store_name, s.logo_url AS store_logo, s.rating_avg AS store_rating, s.rating_count AS store_rating_count,
            c.name AS category_name, c.slug AS category_slug, sc.name AS subcategory_name, sc.slug AS subcategory_slug
     FROM favorites f JOIN products p ON p.id = f.product_id JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id
     JOIN categories c ON c.id = p.category_id LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
     WHERE f.user_id = ? AND p.status = 'approved' AND s.is_active = 1 AND m.status = 'approved' ORDER BY f.created_at DESC`,
    [req.user.id]
  );
  const items = rows.map((r) => ({
    id: r.id,
    name: r.name,
    price: round2(r.price),
    discount_price: r.discount_price,
    effective_price: round2(r.discount_price != null && r.discount_price < r.price ? r.discount_price : r.price),
    unit_label: r.unit_label,
    rating_avg: r.rating_avg,
    rating_count: r.rating_count,
    sales_count: r.sales_count,
    is_featured: !!r.is_featured,
    images: all('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id', [r.id]).map((i) => i.url),
    store: { id: r.store_id, name: r.store_name, logo: r.store_logo, rating_avg: r.store_rating, rating_count: r.store_rating_count },
    category: { id: r.category_id, name: r.category_name, slug: r.category_slug },
    subcategory: r.subcategory_id ? { id: r.subcategory_id, name: r.subcategory_name, slug: r.subcategory_slug } : null,
    stock: r.stock,
    description: r.description,
  }));
  res.json({ items });
});

router.post('/favorites/:productId', (req, res) => {
  const productId = toNum(req.params.productId);
  if (!get('SELECT id FROM products WHERE id = ?', [productId])) return bad(res, 404, 'المنتج غير موجود');
  const existing = get('SELECT 1 AS x FROM favorites WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
  if (existing) {
    run('DELETE FROM favorites WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
    return res.json({ favorited: false });
  }
  run('INSERT INTO favorites(user_id, product_id, created_at) VALUES(?,?,?)', [req.user.id, productId, now()]);
  res.json({ favorited: true });
});

router.get('/favorites/ids', (req, res) => {
  res.json({ ids: all('SELECT product_id FROM favorites WHERE user_id = ?', [req.user.id]).map((r) => r.product_id) });
});

/* ---------------- Addresses ---------------- */

router.get('/addresses', (req, res) => {
  res.json({ items: all('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [req.user.id]) });
});

router.post('/addresses', (req, res) => {
  const { label, governorate, city, area, details, phone, is_default: isDefault } = req.body || {};
  if (!governorate || !city || !area || !details) return bad(res, 400, 'أكمل بيانات العنوان (المحافظة، المدينة، المنطقة، التفاصيل)');
  if (!get('SELECT id FROM delivery_zones WHERE governorate = ? AND city = ? AND area = ? AND is_active = 1', [governorate, city, area])) {
    return bad(res, 400, 'هذه المنطقة غير مدعومة للتوصيل حاليًا، اختر منطقة أخرى');
  }
  const makeDefault = bool(isDefault) || !get('SELECT id FROM addresses WHERE user_id = ?', [req.user.id]);
  const out = tx(() => {
    if (makeDefault) run('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
    const r = run(
      'INSERT INTO addresses(user_id,label,governorate,city,area,details,phone,is_default,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      [req.user.id, label || 'المنزل', governorate, city, area, details, phone || req.user.phone || null, makeDefault ? 1 : 0, now()]
    );
    return r.lastInsertRowid;
  });
  res.status(201).json({ item: get('SELECT * FROM addresses WHERE id = ?', [out]) });
});

router.put('/addresses/:id', (req, res) => {
  const addr = get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [toNum(req.params.id), req.user.id]);
  if (!addr) return bad(res, 404, 'العنوان غير موجود');
  const { label, governorate, city, area, details, phone, is_default: isDefault } = req.body || {};
  const next = {
    label: label ?? addr.label,
    governorate: governorate ?? addr.governorate,
    city: city ?? addr.city,
    area: area ?? addr.area,
    details: details ?? addr.details,
    phone: phone ?? addr.phone,
  };
  if (!get('SELECT id FROM delivery_zones WHERE governorate = ? AND city = ? AND area = ? AND is_active = 1', [next.governorate, next.city, next.area])) {
    return bad(res, 400, 'هذه المنطقة غير مدعومة للتوصيل حاليًا');
  }
  tx(() => {
    if (bool(isDefault)) run('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [req.user.id]);
    run(
      'UPDATE addresses SET label=?, governorate=?, city=?, area=?, details=?, phone=?, is_default=? WHERE id = ?',
      [next.label, next.governorate, next.city, next.area, next.details, next.phone, bool(isDefault) ? 1 : addr.is_default, addr.id]
    );
  });
  res.json({ item: get('SELECT * FROM addresses WHERE id = ?', [addr.id]) });
});

router.delete('/addresses/:id', (req, res) => {
  const addr = get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [toNum(req.params.id), req.user.id]);
  if (!addr) return bad(res, 404, 'العنوان غير موجود');
  run('DELETE FROM addresses WHERE id = ?', [addr.id]);
  res.json({ ok: true });
});

/* ---------------- Coupons ---------------- */

router.post('/coupons/validate', (req, res) => {
  const cart = cartDetailed(req.user.id);
  const { code, subtotal } = req.body || {};
  const amount = subtotal != null ? round2(toNum(subtotal)) : cart.subtotal;
  const result = evaluateCoupon(code, amount);
  if (result.error) return bad(res, 400, result.error);
  res.json({ discount: result.discount, code: result.coupon.code, type: result.coupon.type, value: result.coupon.value });
});

router.get('/coupons/public', (req, res) => {
  const ts = now();
  res.json({
    items: all(
      `SELECT code, type, value, min_order, max_discount, ends_at FROM coupons
       WHERE is_active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
       ORDER BY id DESC LIMIT 10`,
      [ts, ts]
    ),
  });
});

/* ---------------- Orders ---------------- */

function orderDetail(orderId, userId = null) {
  const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order || (userId && order.user_id !== userId)) return null;
  const subs = all(
    `SELECT so.*, s.name AS store_name, s.logo_url AS store_logo, s.address AS store_address, COALESCE(m.contact_phone, m.whatsapp) AS store_phone,
            m.contact_phone AS merchant_phone, m.user_id AS merchant_user_id, da.name AS agent_name, da.phone AS agent_phone,
            z.area AS zone_area, z.eta_hours
     FROM sub_orders so JOIN stores s ON s.id = so.store_id JOIN merchants m ON m.id = so.merchant_id
     LEFT JOIN delivery_agents da ON da.id = so.delivery_agent_id
     LEFT JOIN delivery_zones z ON z.id = so.zone_id
     WHERE so.order_id = ? ORDER BY so.id`,
    [orderId]
  );
  const subViews = subs.map((so) => ({
    ...so,
    is_cold_chain: !!so.is_cold_chain,
    items: all('SELECT * FROM order_items WHERE sub_order_id = ? ORDER BY id', [so.id]).map((it) => ({
      ...it,
      options: it.options ? JSON.parse(it.options) : {},
      is_cold_chain: !!it.is_cold_chain,
    })),
  }));
  const timeline = [
    { key: 'pending_merchant', label: 'تم إنشاء الطلب', at: order.created_at },
    { key: 'accepted', label: 'تم قبول الطلب', at: subs.map((s) => s.accepted_at).filter(Boolean).sort()[0] || null },
    { key: 'ready', label: 'جاهز للاستلام', at: subs.map((s) => s.ready_at).filter(Boolean).sort()[0] || null },
    { key: 'out_for_delivery', label: 'خرج للتوصيل', at: subs.map((s) => s.picked_at).filter(Boolean).sort()[0] || null },
    { key: 'delivered', label: 'تم التسليم', at: subs.map((s) => s.delivered_at).filter(Boolean).sort().reverse()[0] || null },
  ];
  return { order, subOrders: subViews, timeline };
}

router.post('/orders', (req, res) => {
  const b = req.body || {};
  const cart = cartDetailed(req.user.id);
  if (!cart.items.length) return bad(res, 400, 'سلة التسوق فارغة');
  const unavailable = cart.items.filter((i) => !i.available);
  if (unavailable.length) {
    return bad(res, 400, `بعض المنتجات غير متاحة بالكمية المطلوبة: ${unavailable.map((i) => i.product_name).join('، ')}`);
  }

  let address = null;
  if (b.address_id) {
    address = get('SELECT * FROM addresses WHERE id = ? AND user_id = ?', [toNum(b.address_id), req.user.id]);
    if (!address) return bad(res, 404, 'عنوان التوصيل غير موجود');
  }
  const customerName = b.customer_name || address?.label ? (b.customer_name || req.user.name) : req.user.name;
  const phone = b.phone || address?.phone || req.user.phone;
  const governorate = b.governorate || address?.governorate;
  const city = b.city || address?.city;
  const area = b.area || address?.area;
  const details = b.details || address?.details;
  if (!governorate || !city || !area || !details) return bad(res, 400, 'أكمل بيانات عنوان التوصيل');
  if (!phone) return bad(res, 400, 'أدخل رقم الهاتف');

  const paymentMethod = b.payment_method === 'online' ? 'online' : 'cod';
  if (paymentMethod === 'online' && !setting('payment_online_enabled', false)) {
    return bad(res, 400, 'الدفع الإلكتروني غير مفعّل حاليًا، اختر الدفع عند الاستلام');
  }

  const zone = get('SELECT * FROM delivery_zones WHERE governorate = ? AND city = ? AND area = ? AND is_active = 1', [governorate, city, area]);
  if (!zone) return bad(res, 400, 'منطقة التوصيل هذه غير متاحة حاليًا، اختر منطقة أخرى');

  // store-level delivery area restriction
  for (const g of cart.groups) {
    const allowed = all('SELECT zone_id FROM store_zones WHERE store_id = ?', [g.store_id]);
    if (allowed.length && !allowed.some((z) => z.zone_id === zone.id)) {
      return bad(res, 400, `المتجر "${g.store_name}" لا يُوصّل إلى منطقتك المختارة`);
    }
    if (g.items.some((i) => i.is_cold_chain) && !zone.supports_cold_chain) {
      return bad(res, 400, `المنتجات المبردة من "${g.store_name}" لا تُوصل إلى ${area} لعدم توفر سلسلة تبريد`);
    }
  }

  let discount = 0;
  let coupon = null;
  if (b.coupon_code) {
    const evaluated = evaluateCoupon(b.coupon_code, cart.subtotal);
    if (evaluated.error) return bad(res, 400, evaluated.error);
    discount = evaluated.discount;
    coupon = evaluated.coupon;
  }

  try {
    const orderId = tx(() => {
      const ts = now();
      const subtotal = cart.subtotal;
      const groups = cart.groups;
      const fees = groups.map(() => zone.fee);
      let allocatedDiscount = 0;
      const storeSubtotals = groups.map((g) => g.subtotal);
      const lastIdx = groups.length - 1;
      const perStore = groups.map((g, idx) => {
        if (discount <= 0) return 0;
        if (idx === lastIdx) return round2(discount - allocatedDiscount);
        const share = round2((discount * g.subtotal) / subtotal);
        allocatedDiscount = round2(allocatedDiscount + share);
        return share;
      });
      const totalDiscount = round2(perStore.reduce((s, d) => s + d, 0));
      const totalFees = round2(fees.reduce((s, f) => s + f, 0));
      const total = round2(subtotal - totalDiscount + totalFees);
      const code = `JZ-${ts.slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

      const orderRes = run(
        `INSERT INTO orders(code,user_id,address_id,customer_name,phone,governorate,city,area,details,payment_method,coupon_id,coupon_code,subtotal,discount,delivery_fee,total,status,notes,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [code, req.user.id, address?.id || null, customerName, phone, governorate, city, area, details, paymentMethod, coupon?.id || null, coupon?.code || null,
          subtotal, totalDiscount, totalFees, total, 'pending_merchant', b.notes || null, ts, ts]
      );
      const oid = orderRes.lastInsertRowid;
      run('INSERT INTO payments(order_id,method,amount,status,reference,created_at) VALUES(?,?,?,?,?,?)', [
        oid, paymentMethod, total, paymentMethod === 'cod' ? 'pending' : 'pending', null, ts,
      ]);

      const merchantNotified = new Set();
      groups.forEach((g, idx) => {
        const isCold = g.items.some((i) => i.is_cold_chain) ? 1 : 0;
        const subSubtotal = round2(g.subtotal);
        const subDiscount = perStore[idx];
        const fee = round2(fees[idx]);
        const subTotal = round2(subSubtotal - subDiscount + fee);
        const merchant = get('SELECT m.* FROM merchants m JOIN stores s ON s.merchant_id = m.id WHERE s.id = ?', [g.store_id]);
        const subRes = run(
          `INSERT INTO sub_orders(order_id,store_id,merchant_id,subtotal,discount,delivery_fee,total,status,is_cold_chain,zone_id,created_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
          [oid, g.store_id, merchant.id, subSubtotal, subDiscount, fee, subTotal, 'pending_merchant', isCold, zone.id, ts]
        );
        for (const item of g.items) {
          const prod = get('SELECT * FROM products WHERE id = ?', [item.product_id]);
          run(
            `INSERT INTO order_items(order_id,sub_order_id,product_id,store_id,product_name,variant_label,variant_id,options,unit_price,qty,line_total,is_cold_chain)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
            [oid, subRes.lastInsertRowid, item.product_id, g.store_id, item.product_name, item.variant_label || null, item.variant_id || null,
              item.options_label ? JSON.stringify({ size: item.options.size, color: item.options.color, label: item.options_label }) : null,
              item.unit_price, item.qty, item.line_total, prod?.is_cold_chain ? 1 : 0]
          );
          if (item.variant_id) {
            run('UPDATE product_variants SET stock = stock - ? WHERE id = ?', [item.qty, item.variant_id]);
          } else {
            run('UPDATE products SET stock = stock - ? WHERE id = ?', [item.qty, item.product_id]);
          }
        }
        if (!merchantNotified.has(merchant.user_id)) {
          merchantNotified.add(merchant.user_id);
          notify(merchant.user_id, 'طلب جديد وصل متجرك 🛍️', `طلب جديد ${code} يحتاج مراجعتك وموافقتك.`, 'order', '/merchant/orders');
        }
      });

      if (coupon) run('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?', [coupon.id]);
      const cartRow = get('SELECT id FROM carts WHERE user_id = ?', [req.user.id]);
      if (cartRow) run('DELETE FROM cart_items WHERE cart_id = ?', [cartRow.id]);
      notify(req.user.id, 'تم إنشاء طلبك بنجاح', `رقم الطلب ${code}. سيتم إرساله للتاجر للموافقة عليه.`, 'order', `/orders/${oid}`);
      return oid;
    });
    res.status(201).json(orderDetail(orderId, req.user.id));
  } catch (err) {
    console.error('order create failed', err);
    res.status(500).json({ error: 'تعذر إنشاء الطلب، حاول مرة أخرى' });
  }
});

router.get('/orders', (req, res) => {
  const rows = all('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC', [req.user.id]);
  const items = rows.map((o) => ({
    ...o,
    stores: all('SELECT so.id AS sub_order_id, so.status, so.total, s.name AS store_name, s.logo_url AS store_logo FROM sub_orders so JOIN stores s ON s.id = so.store_id WHERE so.order_id = ?', [o.id]),
    item_count: get('SELECT COALESCE(SUM(qty),0) AS c FROM order_items WHERE order_id = ?', [o.id])?.c || 0,
  }));
  res.json({ items });
});

router.get('/orders/:id', (req, res) => {
  const detail = orderDetail(toNum(req.params.id), req.user.id);
  if (!detail) return bad(res, 404, 'الطلب غير موجود');
  res.json(detail);
});

router.post('/orders/:id/cancel', (req, res) => {
  const order = get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [toNum(req.params.id), req.user.id]);
  if (!order) return bad(res, 404, 'الطلب غير موجود');
  if (!['pending_merchant', 'accepted'].includes(order.status)) {
    return bad(res, 400, 'لا يمكن إلغاء الطلب في حالته الحالية، تواصل مع الدعم الفني');
  }
  tx(() => {
    const subs = all('SELECT id FROM sub_orders WHERE order_id = ?', [order.id]);
    for (const s of subs) cancelSubOrder(s.id, 'تم الإلغاء بواسطة العميل');
    recalcOrderStatus(order.id);
  });
  res.json(orderDetail(order.id, req.user.id));
});

/* ---------------- Notifications ---------------- */

router.get('/notifications', (req, res) => {
  const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.user.id]);
  const unread = get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id])?.c || 0;
  res.json({ items, unread });
});

router.post('/notifications/:id/read', (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [toNum(req.params.id), req.user.id]);
  res.json({ ok: true });
});

router.post('/notifications/read-all', (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
  res.json({ ok: true });
});

/* ---------------- Complaints / support ---------------- */

router.get('/complaints', (req, res) => {
  res.json({ items: all('SELECT * FROM complaints WHERE user_id = ? ORDER BY id DESC', [req.user.id]) });
});

router.post('/complaints', (req, res) => {
  const { subject, message, order_id: orderId } = req.body || {};
  if (!subject || !message) return bad(res, 400, 'أدخل عنوان الشكوى أو الاستفسار وتفاصيله');
  const ts = now();
  const r = run('INSERT INTO complaints(user_id,order_id,subject,message,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', [
    req.user.id, orderId ? toNum(orderId) : null, subject, message, 'open', ts, ts,
  ]);
  res.status(201).json({ item: get('SELECT * FROM complaints WHERE id = ?', [r.lastInsertRowid]) });
});

/* ---------------- Custom (made-to-order) requests ---------------- */

router.get('/custom-requests', (req, res) => {
  const items = all(
    `SELECT cr.*, p.name AS product_name, s.name AS store_name FROM custom_requests cr JOIN products p ON p.id = cr.product_id JOIN stores s ON s.id = cr.store_id
     WHERE cr.user_id = ? ORDER BY cr.id DESC`,
    [req.user.id]
  );
  res.json({ items });
});

router.post('/custom-requests', (req, res) => {
  const { product_id: productId, size, color, quantity, design_notes: designNotes } = req.body || {};
  const product = get(
    `SELECT p.*, s.name AS store_name FROM products p JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id
     WHERE p.id = ? AND p.status = 'approved' AND s.is_active = 1 AND m.status = 'approved'`,
    [toNum(productId)]
  );
  if (!product) return bad(res, 404, 'المنتج غير متاح لطلب تصميم خاص');
  if (!designNotes && !size && !color) return bad(res, 400, 'حدد تفاصيل التصميم المطلوب');
  const ts = now();
  const r = run(
    `INSERT INTO custom_requests(user_id,product_id,store_id,size,color,quantity,design_notes,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [req.user.id, product.id, product.store_id, size || null, color || null, Math.max(1, toNum(quantity, 1)), designNotes || null, 'requested', ts, ts]
  );
  const merchant = get('SELECT m.user_id, m.store_name FROM merchants m JOIN stores s ON s.merchant_id = m.id WHERE s.id = ?', [product.store_id]);
  notify(merchant.user_id, 'طلب تصميم خاص جديد', `عميل يطلب تصميمًا خاصًا لمنتج "${product.name}". راجع الطلب وحدد السعر ومدة التنفيذ.`, 'custom', '/merchant/custom');
  res.status(201).json({ item: get('SELECT * FROM custom_requests WHERE id = ?', [r.lastInsertRowid]) });
});

router.post('/custom-requests/:id/respond', (req, res) => {
  const cr = get('SELECT * FROM custom_requests WHERE id = ? AND user_id = ?', [toNum(req.params.id), req.user.id]);
  if (!cr) return bad(res, 404, 'الطلب غير موجود');
  const action = req.body?.action;
  if (action === 'accept' && cr.status === 'offer_sent') {
    run("UPDATE custom_requests SET status = 'accepted', customer_response = 'accepted', updated_at = ? WHERE id = ?", [now(), cr.id]);
  } else if (action === 'decline' && cr.status === 'offer_sent') {
    run("UPDATE custom_requests SET status = 'rejected', customer_response = 'declined', updated_at = ? WHERE id = ?", [now(), cr.id]);
  } else if (action === 'cancel' && ['requested', 'offer_sent'].includes(cr.status)) {
    run("UPDATE custom_requests SET status = 'cancelled', updated_at = ? WHERE id = ?", [now(), cr.id]);
  } else {
    return bad(res, 400, 'إجراء غير مسموح في هذه الحالة');
  }
  const merchant = get('SELECT m.user_id FROM merchants m JOIN stores s ON s.merchant_id = m.id WHERE s.id = ?', [cr.store_id]);
  notify(merchant?.user_id, 'تحديث على طلب تصميم خاص', `العميل ${action === 'accept' ? 'وافق على العرض' : action === 'decline' ? 'رفض العرض' : 'ألغى الطلب'}.`, 'custom', '/merchant/custom');
  res.json({ item: get('SELECT * FROM custom_requests WHERE id = ?', [cr.id]) });
});

/* ---------------- Wholesale (B2B) requests ---------------- */

router.get('/wholesale-requests', (req, res) => {
  res.json({ items: all('SELECT * FROM wholesale_requests WHERE user_id = ? ORDER BY id DESC', [req.user.id]) });
});

router.post('/wholesale-requests', (req, res) => {
  const { business_name: businessName, contact_phone: contactPhone, needs } = req.body || {};
  if (!businessName || !contactPhone || !needs) return bad(res, 400, 'أدخل اسم النشاط ورقم التواصل والاحتياجات');
  const r = run('INSERT INTO wholesale_requests(user_id,business_name,contact_phone,needs,status,created_at) VALUES(?,?,?,?,?,?)', [
    req.user.id, businessName, contactPhone, needs, 'new', now(),
  ]);
  res.status(201).json({ item: get('SELECT * FROM wholesale_requests WHERE id = ?', [r.lastInsertRowid]) });
});

export default router;
