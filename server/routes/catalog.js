import { Router } from 'express';
import { all, get, run } from '../db.js';
import { auth } from '../auth.js';
import { bad, bool, getSettings, now, parseCSV, round2, statusLabels } from '../utils.js';

const router = Router();

export const PRODUCT_SELECT = `
  SELECT p.*, s.name AS store_name, s.logo_url AS store_logo, s.rating_avg AS store_rating, s.rating_count AS store_rating_count,
         m.store_name AS merchant_name, m.status AS merchant_status,
         c.name AS category_name, c.slug AS category_slug, sc.name AS subcategory_name, sc.slug AS subcategory_slug
  FROM products p
  JOIN stores s ON s.id = p.store_id
  JOIN merchants m ON m.id = s.merchant_id
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
`;

export function serializeProduct(row, images) {
  const price = round2(row.price);
  const discountPrice = row.discount_price != null ? round2(row.discount_price) : null;
  const effective = discountPrice != null && discountPrice < price ? discountPrice : price;
  const imgs = images || all('SELECT id, url, sort FROM product_images WHERE product_id = ? ORDER BY sort, id', [row.id]);
  return {
    id: row.id,
    store_id: row.store_id,
    category_id: row.category_id,
    subcategory_id: row.subcategory_id,
    name: row.name,
    description: row.description,
    price,
    discount_price: discountPrice,
    effective_price: effective,
    unit_label: row.unit_label,
    stock: row.stock,
    origin: row.origin,
    brand: row.brand,
    packaging: row.packaging,
    production_date: row.production_date,
    expiry_date: row.expiry_date,
    is_cold_chain: !!row.is_cold_chain,
    fish_state: row.fish_state,
    cleaned_option: !!row.cleaned_option,
    cutting_available: !!row.cutting_available,
    catch_source: row.catch_source,
    available_hours: row.available_hours,
    is_made_to_order: !!row.is_made_to_order,
    prep_days: row.prep_days,
    colors: parseCSV(row.colors),
    sizes: parseCSV(row.sizes),
    is_featured: !!row.is_featured,
    status: row.status,
    rating_avg: row.rating_avg,
    rating_count: row.rating_count,
    sales_count: row.sales_count,
    created_at: row.created_at,
    images: imgs.map((i) => i.url),
    store: {
      id: row.store_id,
      name: row.store_name,
      logo: row.store_logo,
      rating_avg: row.store_rating,
      rating_count: row.store_rating_count,
    },
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    subcategory: row.subcategory_id ? { id: row.subcategory_id, name: row.subcategory_name, slug: row.subcategory_slug } : null,
  };
}

const PUBLIC_FILTER = `p.status = 'approved' AND s.is_active = 1 AND m.status = 'approved'`;

export function findPublicProducts({ where = [], params = [], sort = 'newest', limit = 12, offset = 0 } = {}) {
  const clauses = [PUBLIC_FILTER, ...where];
  const sortMap = {
    price_asc: 'COALESCE(p.discount_price, p.price) ASC',
    price_desc: 'COALESCE(p.discount_price, p.price) DESC',
    bestseller: 'p.sales_count DESC, p.rating_avg DESC',
    rating: 'p.rating_avg DESC, p.rating_count DESC',
    newest: 'p.created_at DESC',
    featured: 'p.is_featured DESC, p.sales_count DESC',
  };
  const order = sortMap[sort] || sortMap.newest;
  const rows = all(
    `${PRODUCT_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  const total = get(
    `SELECT COUNT(*) AS c FROM products p JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id
     JOIN categories c ON c.id = p.category_id LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
     WHERE ${clauses.join(' AND ')}`,
    params
  )?.c || 0;
  const imagesByProduct = new Map();
  if (rows.length) {
    const ids = rows.map((r) => r.id);
    const imgs = all(`SELECT product_id, url FROM product_images WHERE product_id IN (${ids.map(() => '?').join(',')}) ORDER BY sort, id`, ids);
    for (const img of imgs) {
      if (!imagesByProduct.has(img.product_id)) imagesByProduct.set(img.product_id, []);
      imagesByProduct.get(img.product_id).push(img.url);
    }
  }
  return { items: rows.map((r) => serializeProduct(r, imagesByProduct.get(r.id) || [])), total };
}

router.get('/categories', (req, res) => {
  const cats = all('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order, id');
  const subs = all('SELECT * FROM subcategories WHERE is_active = 1 ORDER BY sort_order, id');
  const counts = all(
    `SELECT p.category_id, COUNT(*) AS c FROM products p JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id
     WHERE ${PUBLIC_FILTER} GROUP BY p.category_id`
  );
  const countMap = new Map(counts.map((r) => [r.category_id, r.c]));
  res.json({
    categories: cats.map((c) => ({
      ...c,
      product_count: countMap.get(c.id) || 0,
      subcategories: subs.filter((s) => s.category_id === c.id),
    })),
  });
});

router.get('/home', (req, res) => {
  const ts = now();
  const banners = all(
    `SELECT * FROM banners WHERE is_active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?) ORDER BY position, id`,
    [ts, ts]
  );
  const cats = all('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order, id');
  const subcats = all('SELECT * FROM subcategories WHERE is_active = 1 ORDER BY sort_order, id');
  const bestsellers = findPublicProducts({ sort: 'bestseller', limit: 8 }).items;
  const newest = findPublicProducts({ sort: 'newest', limit: 8 }).items;
  const sina = findPublicProducts({
    where: [`(p.origin LIKE '%سيناء%' OR c.slug IN ('olive','handmade'))`],
    sort: 'featured',
    limit: 8,
  }).items;
  const offers = findPublicProducts({ where: ['p.discount_price IS NOT NULL AND p.discount_price < p.price'], sort: 'bestseller', limit: 8 }).items;
  const topRated = findPublicProducts({ sort: 'rating', limit: 8 }).items;
  const stores = all(
    `SELECT s.*, c.name AS category_name, m.store_name AS merchant_name,
       (SELECT COUNT(*) FROM promotions pr WHERE pr.store_id = s.id AND pr.type = 'store' AND pr.status = 'approved' AND (pr.ends_at IS NULL OR pr.ends_at >= ?)) AS active_promos
     FROM stores s JOIN merchants m ON m.id = s.merchant_id LEFT JOIN categories c ON c.id = s.category_id
     WHERE s.is_active = 1 AND m.status = 'approved'
     ORDER BY active_promos DESC, s.rating_avg DESC, s.rating_count DESC LIMIT 6`,
    [now()]
  );
  const settings = getSettings();
  res.json({
    banners,
    categories: cats.map((c) => ({ ...c, subcategories: subcats.filter((s) => s.category_id === c.id) })),
    bestsellers,
    newest,
    sina,
    offers,
    topRated,
    featuredStores: stores,
    settings: {
      app_name: settings.app_name || 'جذور',
      tagline: settings.tagline || 'من قلب سينا.. لكل مصر',
      slogan: settings.slogan || 'تسوق بذكاء.. وادعم منتجاتنا الأصيلة',
      payment_online_enabled: !!settings.payment_online_enabled,
      plans: settings.plans || [],
      featured_fee: settings.featured_fee ?? 50,
    },
  });
});

router.get('/products', (req, res) => {
  const { q, category, subcategory, store, sort = 'newest', discounted, featured, sina, min, max } = req.query;
  const where = [];
  const params = [];
  if (q) {
    const like = `%${String(q).trim()}%`;
    where.push(`(p.name LIKE ? OR p.description LIKE ? OR p.brand LIKE ? OR s.name LIKE ? OR c.name LIKE ? OR sc.name LIKE ?)`);
    params.push(like, like, like, like, like, like);
  }
  if (category) {
    if (/^\d+$/.test(String(category))) {
      where.push('p.category_id = ?');
      params.push(Number(category));
    } else {
      where.push('c.slug = ?');
      params.push(String(category));
    }
  }
  if (subcategory) {
    if (/^\d+$/.test(String(subcategory))) {
      where.push('p.subcategory_id = ?');
      params.push(Number(subcategory));
    } else {
      where.push('sc.slug = ?');
      params.push(String(subcategory));
    }
  }
  if (store) {
    where.push('p.store_id = ?');
    params.push(Number(store));
  }
  if (discounted === '1' || discounted === 'true') where.push('p.discount_price IS NOT NULL AND p.discount_price < p.price');
  if (featured === '1' || featured === 'true') where.push('p.is_featured = 1');
  if (sina === '1') where.push(`(p.origin LIKE '%سيناء%' OR c.slug IN ('olive','handmade'))`);
  if (min) { where.push('COALESCE(p.discount_price, p.price) >= ?'); params.push(Number(min)); }
  if (max) { where.push('COALESCE(p.discount_price, p.price) <= ?'); params.push(Number(max)); }

  const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 20));
  const page = Math.max(1, Number(req.query.page) || 1);
  const { items, total } = findPublicProducts({ where, params, sort: String(sort), limit, offset: (page - 1) * limit });
  res.json({ items, total, page, pages: Math.ceil(total / limit) || 1 });
});

router.get('/products/:id', (req, res) => {
  const row = get(
    `${PRODUCT_SELECT} WHERE p.id = ? AND p.status = 'approved' AND s.is_active = 1 AND m.status = 'approved'`,
    [Number(req.params.id)]
  );
  if (!row) return bad(res, 404, 'المنتج غير متوفر أو غير منشور');
  const product = serializeProduct(row);
  const images = all('SELECT id, url, sort FROM product_images WHERE product_id = ? ORDER BY sort, id', [row.id]);
  const variants = all('SELECT * FROM product_variants WHERE product_id = ? ORDER BY sort, id', [row.id]);
  const reviews = all(
    `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS user_name
     FROM product_reviews r JOIN users u ON u.id = r.user_id
     WHERE r.product_id = ? ORDER BY r.created_at DESC LIMIT 30`,
    [row.id]
  );
  const similar = findPublicProducts({
    where: ['p.id <> ?', '(p.subcategory_id = ? OR p.category_id = ?)'],
    params: [row.id, row.subcategory_id, row.category_id],
    sort: 'rating',
    limit: 6,
  }).items;
  const store = get(
    `SELECT s.*, m.store_name AS merchant_name, c.name AS category_name,
       (SELECT COUNT(*) FROM products WHERE store_id = s.id AND status = 'approved') AS products_count
     FROM stores s JOIN merchants m ON m.id = s.merchant_id LEFT JOIN categories c ON c.id = s.category_id WHERE s.id = ?`,
    [row.store_id]
  );
  const storeZones = all('SELECT z.* FROM store_zones sz JOIN delivery_zones z ON z.id = sz.zone_id WHERE sz.store_id = ? AND z.is_active = 1', [row.store_id]);
  res.json({ product: { ...product, images, variants }, reviews, similar, store, storeZones });
});

router.get('/stores/:id', (req, res) => {
  const store = get(
    `SELECT s.*, m.store_name AS merchant_name, m.description AS merchant_description, c.name AS category_name
     FROM stores s JOIN merchants m ON m.id = s.merchant_id LEFT JOIN categories c ON c.id = s.category_id
     WHERE s.id = ? AND s.is_active = 1 AND m.status = 'approved'`,
    [Number(req.params.id)]
  );
  if (!store) return bad(res, 404, 'المتجر غير متاح');
  const { items, total } = findPublicProducts({ where: ['p.store_id = ?'], params: [store.id], sort: String(req.query.sort || 'bestseller'), limit: 60 });
  res.json({ store, products: items, total });
});

router.get('/search/suggest', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ products: [], stores: [], categories: [] });
  const like = `%${q}%`;
  res.json({
    products: all(`SELECT p.id, p.name, p.price, p.discount_price, p.unit_label FROM products p JOIN stores s ON s.id = p.store_id JOIN merchants m ON m.id = s.merchant_id WHERE ${PUBLIC_FILTER} AND p.name LIKE ? ORDER BY p.sales_count DESC LIMIT 6`, [like]),
    stores: all(`SELECT s.id, s.name FROM stores s JOIN merchants m ON m.id = s.merchant_id WHERE s.is_active = 1 AND m.status = 'approved' AND s.name LIKE ? LIMIT 5`, [like]),
    categories: all('SELECT id, name, slug FROM categories WHERE is_active = 1 AND (name LIKE ? OR tagline LIKE ?) LIMIT 5', [like, like]),
  });
});

router.get('/delivery-zones', (req, res) => {
  res.json({ zones: all('SELECT id, governorate, city, area, fee, eta_hours, supports_cold_chain FROM delivery_zones WHERE is_active = 1 ORDER BY governorate, city, area') });
});

router.get('/faq', (req, res) => {
  res.json({
    items: [
      { q: 'كيف أتابع طلبي؟', a: 'من صفحة "طلباتي" يمكنك متابعة حالة كل طلب وتفاصيل التوصيل.' },
      { q: 'ما هي طرق الدفع المتاحة؟', a: 'حاليًا الدفع عند الاستلام، والدفع الإلكتروني سيضاف عند تفعيل بوابة الدفع.' },
      { q: 'هل يمكنني الطلب من أكثر من متجر؟', a: 'نعم، يتم تقسيم السلة تلقائيًا إلى طلبات فرعية لكل متجر ويظهر لكل منها رسوم توصيل خاصة.' },
      { q: 'كيف تُحسب رسوم التوصيل؟', a: 'حسب المنطقة المختارة، وتظهر الرسوم بوضوح قبل تأكيد الطلب.' },
      { q: 'هل الأسماك تُشحن لكل المحافظات؟', a: 'الأسماك تُوصل فقط للمناطق التي تدعم سلسلة التبريد.' },
      { q: 'كيف أسجل كتاجر؟', a: 'من صفحة تسجيل تاجر جديد، وبعد موافقة الإدارة يظهر متجرك للعملاء.' },
    ],
  });
});

router.post('/products/:id/reviews', auth(['customer']), (req, res) => {
  const productId = Number(req.params.id);
  const { rating, comment } = req.body || {};
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) return bad(res, 400, 'التقييم يجب أن يكون من 1 إلى 5');
  const product = get(`${PRODUCT_SELECT} WHERE p.id = ? AND p.status = 'approved'`, [productId]);
  if (!product) return bad(res, 404, 'المنتج غير موجود');
  const delivered = get(
    `SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id JOIN sub_orders so ON so.id = oi.sub_order_id
     WHERE o.user_id = ? AND oi.product_id = ? AND so.status = 'delivered' LIMIT 1`,
    [req.user.id, productId]
  );
  if (!delivered) return bad(res, 403, 'يمكن تقييم المنتج بعد استلام طلب تم تسليمه فقط');
  run(
    `INSERT INTO product_reviews(product_id,user_id,order_id,rating,comment,created_at) VALUES(?,?,?,?,?,?)
     ON CONFLICT(product_id,user_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment, created_at = excluded.created_at`,
    [productId, req.user.id, delivered.id, r, comment || null, now()]
  );
  const agg = get('SELECT AVG(rating) AS avg, COUNT(*) AS c FROM product_reviews WHERE product_id = ?', [productId]);
  run('UPDATE products SET rating_avg = ?, rating_count = ? WHERE id = ?', [round2(agg.avg), agg.c, productId]);
  const storeAgg = get(
    `SELECT AVG(r.rating) AS avg, COUNT(*) AS c FROM product_reviews r JOIN products p ON p.id = r.product_id WHERE p.store_id = ?`,
    [product.store_id]
  );
  run('UPDATE stores SET rating_avg = ?, rating_count = ? WHERE id = ?', [round2(storeAgg.avg), storeAgg.c, product.store_id]);
  res.status(201).json({ ok: true });
});

export default router;
