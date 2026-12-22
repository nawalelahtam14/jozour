import { all, get, run, tx } from './db.js';
import { hashPassword } from './auth.js';
import { now, setSetting } from './utils.js';

const PW = {
  admin: process.env.ADMIN_PASSWORD || 'Admin@2025',
  merchant: process.env.MERCHANT_PASSWORD || 'Merchant@2025',
  customer: process.env.CUSTOMER_PASSWORD || 'Customer@2025',
  delivery: process.env.DELIVERY_PASSWORD || 'Delivery@2025',
};

const img = (n) => `/images/${n}.svg`;

function addUser({ name, email, phone, password, role, roleId, governorate, city, address, avatar }) {
  const r = run(
    'INSERT INTO users(name,email,phone,password_hash,role,role_id,governorate,city,address,avatar_url,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    [name, email, phone, hashPassword(password), role, roleId, governorate || null, city || null, address || null, avatar || null, now()]
  );
  if (role === 'customer') run('INSERT INTO customers(user_id,created_at) VALUES(?,?)', [r.lastInsertRowid, now()]);
  return r.lastInsertRowid;
}

function addProduct(p) {
  const r = run(
    `INSERT INTO products(store_id,category_id,subcategory_id,name,description,price,discount_price,unit_label,stock,origin,brand,packaging,
      production_date,expiry_date,is_cold_chain,fish_state,cleaned_option,cutting_available,catch_source,available_hours,is_made_to_order,prep_days,
      colors,sizes,is_featured,status,rating_avg,rating_count,sales_count,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      p.storeId, p.categoryId, p.subcategoryId || null, p.name, p.description || null, p.price, p.discountPrice ?? null,
      p.unit || 'كجم', p.stock ?? 20, p.origin || 'شمال سيناء', p.brand || null, p.packaging || null, p.productionDate || null,
      p.expiryDate || null, p.cold ? 1 : 0, p.fishState || null, p.cleaned ? 1 : 0, p.cutting ? 1 : 0, p.catchSource || null,
      p.availableHours || null, p.madeToOrder ? 1 : 0, p.prepDays ?? null, p.colors || null, p.sizes || null, p.featured ? 1 : 0,
      'approved', p.rating ?? 4.5, p.ratingCount ?? 0, p.sales ?? 0, now(), now(),
    ]
  );
  const id = r.lastInsertRowid;
  const urls = Array.isArray(p.images) ? p.images : [img(p.image || 'p-olive-oil')];
  urls.forEach((url, i) => run('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,?)', [id, url, i]));
  (p.variants || []).forEach((v, i) =>
    run('INSERT INTO product_variants(product_id,label,price,stock,kind,sort) VALUES(?,?,?,?,?,?)', [
      id, v.label, v.price, v.stock ?? 30, v.kind || 'weight', i,
    ])
  );
  return id;
}

export async function seedIfEmpty() {
  const existing = get('SELECT COUNT(*) AS c FROM users')?.c ?? 0;
  if (existing > 0) return false;
  if (process.env.SEED_DEMO === 'false' || process.env.SEED_DEMO === '0') return false;

  tx(() => {
    // ---------- settings ----------
    setSetting('default_commission', 10);
    setSetting('low_stock_threshold', 5);
    setSetting('min_withdrawal', 500);
    setSetting('agent_fee_per_order', 20);
    setSetting('payment_online_enabled', false);
    setSetting('auto_approve_products', false);
    setSetting('featured_product_price_per_day', 30);
    setSetting('featured_store_price_per_day', 80);
    setSetting('subscription_plans', [
      { key: 'gold', name: 'عضوية جذور الذهبية', price: 150, days: 30, features: ['ظهور مميز للمتجر', 'عمولة أقل 1%', 'دعم أسرع'] },
      { key: 'platinum', name: 'عضوية جذور البلاتينية', price: 350, days: 90, features: ['ظهور مميز', 'عمولة أقل 2%', 'تقارير متقدمة'] },
    ]);
    setSetting('merchant_services', [
      { key: 'photo', name: 'تصوير المنتجات', price: 250, desc: 'جلسة تصوير احترافية حتى 10 منتجات' },
      { key: 'packaging', name: 'تصميم التغليف', price: 400, desc: 'تصميم عبوة وملصق خاص بعلامتك' },
      { key: 'marketing', name: 'تسويق رقمي', price: 600, desc: 'حملة إعلانية لمدة أسبوع' },
    ]);

    // ---------- delivery zones ----------
    const zones = [
      ['شمال سيناء', 'العريش', 'العريش - وسط المدينة', 25, 24, 1],
      ['شمال سيناء', 'العريش', 'المساعيد', 30, 24, 1],
      ['شمال سيناء', 'العريش', 'الريسة', 35, 24, 1],
      ['شمال سيناء', 'الشيخ زويد', 'الشيخ زويد', 40, 36, 1],
      ['شمال سيناء', 'رفح', 'رفح', 45, 48, 1],
      ['شمال سيناء', 'بئر العبد', 'بئر العبد', 35, 36, 1],
      ['شمال سيناء', 'الحسنة', 'الحسنة', 55, 48, 0],
      ['شمال سيناء', 'نخل', 'نخل', 60, 48, 0],
      ['بورسعيد', 'بورسعيد', 'بورسعيد', 60, 48, 1],
      ['الإسماعيلية', 'الإسماعيلية', 'الإسماعيلية', 65, 48, 1],
      ['القاهرة', 'القاهرة', 'مدينة نصر', 70, 72, 0],
      ['القاهرة', 'القاهرة', 'المعادي', 70, 72, 0],
      ['الجيزة', 'الجيزة', 'الدقي', 75, 72, 0],
      ['الدقهلية', 'المنصورة', 'المنصورة', 75, 72, 0],
      ['الإسكندرية', 'الإسكندرية', 'سموحة', 80, 72, 0],
    ];
    const zoneIds = zones.map((z) =>
      run(
        'INSERT INTO delivery_zones(governorate,city,area,fee,eta_hours,supports_cold_chain,is_active) VALUES(?,?,?,?,?,?,1)',
        z
      ).lastInsertRowid
    );

    // ---------- categories & subcategories ----------
    const catDefs = [
      { name: 'العطارة والأعشاب والتوابل', slug: 'attara', tagline: 'أعشاب وتوابل سيناوية أصلية', image: 'cat-attara', rate: 8, subs: [
        ['الأعشاب الطبيعية', 'herbs'], ['التوابل والبهارات', 'spices'], ['البذور والحبوب', 'seeds'], ['الخلطات الجاهزة', 'mixes'],
      ] },
      { name: 'زيت الزيتون والمنتجات السيناوية', slug: 'olive', tagline: 'زيت زيتون بكر ومنتجات من قلب سينا', image: 'cat-olive', rate: 10, subs: [
        ['زيت الزيتون', 'olive-oil'], ['منتجات الزيتون', 'olive-products'], ['منتجات سيناوية محلية', 'local'], ['منتجات العناية الطبيعية', 'natural-care'],
      ] },
      { name: 'التطريز والمشغولات اليدوية', slug: 'handmade', tagline: 'تراث سيناوي بأيدي حرفيين', image: 'cat-handmade', rate: 12, subs: [
        ['الملابس المطرزة', 'clothes'], ['الإكسسوارات', 'accessories'], ['المفروشات والديكور', 'decor'], ['الهدايا التذكارية', 'gifts'],
      ] },
      { name: 'الأسماك والمأكولات البحرية', slug: 'seafood', tagline: 'طازج من بحر سينا بتوصيل مبرّد', image: 'cat-seafood', rate: 5, subs: [
        ['الأسماك الطازجة', 'fresh'], ['الأسماك المجمدة', 'frozen'], ['المنتجات المجهزة', 'prepared'],
      ] },
    ];
    const cats = {};
    const subs = {};
    catDefs.forEach((c, i) => {
      const cid = run(
        'INSERT INTO categories(name,slug,tagline,image_url,commission_rate,sort_order,is_active,created_at) VALUES(?,?,?,?,?,?,1,?)',
        [c.name, c.slug, c.tagline, img(c.image), c.rate, i, now()]
      ).lastInsertRowid;
      cats[c.slug] = { id: cid, rate: c.rate };
      subs[c.slug] = {};
      c.subs.forEach((s, j) => {
        const sid = run('INSERT INTO subcategories(category_id,name,slug,sort_order,is_active) VALUES(?,?,?,?,1)', [cid, s[0], s[1], j]).lastInsertRowid;
        subs[c.slug][s[1]] = sid;
      });
    });

    // ---------- users ----------
    const adminId = addUser({ name: 'إدارة جذور', email: 'admin@jozour.com', phone: '01000000001', password: PW.admin, role: 'admin', roleId: 3, governorate: 'شمال سيناء', city: 'العريش' });
    const agentId = addUser({ name: 'محمود مندوب التوصيل', email: 'mandoub@jozour.com', phone: '01000000009', password: PW.delivery, role: 'delivery', roleId: 4, governorate: 'شمال سيناء', city: 'العريش' });
    run('INSERT INTO delivery_agents(user_id,name,phone,vehicle,governorate,is_active,created_at) VALUES(?,?,?,?,?,1,?)', [agentId, 'محمود مندوب التوصيل', '01000000009', 'دراجة نارية', 'شمال سيناء', now()]);
    const cust1 = addUser({ name: 'أحمد سالم', email: 'ahmed@jozour.com', phone: '01000000002', password: PW.customer, role: 'customer', roleId: 1, governorate: 'شمال سيناء', city: 'العريش', address: 'شارع 23 يوليو - العريش' });
    const cust2 = addUser({ name: 'سارة عبد الله', email: 'sara@jozour.com', phone: '01000000003', password: PW.customer, role: 'customer', roleId: 1, governorate: 'القاهرة', city: 'القاهرة', address: 'مدينة نصر - الحي العاشر' });
    addUser({ name: 'حرفيات الشيخ زويد', email: 'pending@jozour.com', phone: '01000000008', password: PW.merchant, role: 'merchant', roleId: 2, governorate: 'شمال سيناء', city: 'الشيخ زويد' });

    run('INSERT INTO addresses(user_id,label,governorate,city,area,details,phone,is_default,created_at) VALUES(?,?,?,?,?,?,?,1,?)', [
      cust1, 'المنزل', 'شمال سيناء', 'العريش', 'العريش - وسط المدينة', 'شارع 23 يوليو، بجوار صيدلية النور', '01000000002', now(),
    ]);
    run('INSERT INTO addresses(user_id,label,governorate,city,area,details,phone,is_default,created_at) VALUES(?,?,?,?,?,?,?,1,?)', [
      cust2, 'المنزل', 'القاهرة', 'القاهرة', 'مدينة نصر', 'الحي العاشر، شارع الخزان', '01000000003', now(),
    ]);

    // pending merchant application (for admin moderation demo)
    const pendUser = get('SELECT id FROM users WHERE email = ?', ['pending@jozour.com']).id;
    run(
      `INSERT INTO merchants(user_id,store_name,logo_url,description,main_category_id,contact_phone,address,governorate,city,activity_proof,status,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      [pendUser, 'حرفيات الشيخ زويد', img('cat-handmade'), 'مشغولات يدوية وتطريز تراثي من الشيخ زويد', cats.handmade.id, '01000000008', 'شارع السوق - الشيخ زويد', 'شمال سيناء', 'الشيخ زويد', 'سجل تجاري رقم 12345 (نموذج تجريبي)', 'pending', now()]
    );

    // ---------- approved stores ----------
    function addMerchant({ email, phone, name, storeName, slug, logo, desc, cat, city, commission }) {
      const uid = addUser({ name, email, phone, password: PW.merchant, role: 'merchant', roleId: 2, governorate: 'شمال سيناء', city });
      const mid = run(
        `INSERT INTO merchants(user_id,store_name,logo_url,description,main_category_id,contact_phone,address,governorate,city,activity_proof,status,reviewed_at,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,'approved',?,?)`,
        [uid, storeName, logo, desc, cat, phone, `شارع السوق - ${city}`, 'شمال سيناء', city, 'إثبات نشاط تجريبي', now(), now()]
      ).lastInsertRowid;
      const sid = run(
        'INSERT INTO stores(merchant_id,name,slug,logo_url,description,category_id,governorate,city,address,is_active,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,?)',
        [mid, storeName, slug, logo, desc, cat, 'شمال سيناء', city, `شارع السوق - ${city}`, now()]
      ).lastInsertRowid;
      if (commission) run('UPDATE merchants SET commission_rate = ? WHERE id = ?', [commission, mid]);
      return { uid, mid, sid };
    }

    const mA = addMerchant({ email: 'attara@jozour.com', phone: '01000000004', name: 'الحاج سليمان العطار', storeName: 'عطارة ابن سينا', slug: 'attara-ibn-sina', logo: img('cat-attara'), desc: 'عطارة وبهارات وأعشاب طبيعية في قلب العريش منذ أكثر من 30 عامًا.', cat: cats.attara.id, city: 'العريش' });
    const mB = addMerchant({ email: 'olive@jozour.com', phone: '01000000005', name: 'أبو خالد', storeName: 'بيت الزيتون السيناوي', slug: 'beit-olive', logo: img('cat-olive'), desc: 'زيت زيتون بكر ممتاز معصور على البارد من مزارع بئر العبد.', cat: cats.olive.id, city: 'بئر العبد' });
    const mC = addMerchant({ email: 'handmade@jozour.com', phone: '01000000006', name: 'أم إبراهيم', storeName: 'تطريز سينا الأصيل', slug: 'sina-embroidery', logo: img('cat-handmade'), desc: 'تطريز سيناوي يدوي: فساتين، شنط، خداديات وهدايا تراثية.', cat: cats.handmade.id, city: 'العريش' });
    const mD = addMerchant({ email: 'fish@jozour.com', phone: '01000000007', name: 'الكابتن يوسف', storeName: 'أسماك بحر سينا', slug: 'sina-sea', logo: img('cat-seafood'), desc: 'أسماك ومأكولات بحرية طازجة يوميًا من بحر المتوسط بسلسلة تبريد.', cat: cats.seafood.id, city: 'العريش' });

    // store zones: general stores cover all active zones, fish store only cold-chain zones
    const coldZoneIds = zones.map((z, i) => ({ id: zoneIds[i], cold: z[5] })).filter((z) => z.cold).map((z) => z.id);
    for (const st of [mA, mB, mC]) for (const zid of zoneIds) run('INSERT OR IGNORE INTO store_zones(store_id,zone_id) VALUES(?,?)', [st.sid, zid]);
    for (const zid of coldZoneIds) run('INSERT OR IGNORE INTO store_zones(store_id,zone_id) VALUES(?,?)', [mD.sid, zid]);

    // ---------- products ----------
    const weights = (prices) => [
      { label: '50 جم', price: prices[0] }, { label: '100 جم', price: prices[1] }, { label: '250 جم', price: prices[2] },
      { label: '500 جم', price: prices[3] }, { label: '1 كجم', price: prices[4] },
    ].map((v, i) => ({ ...v, stock: 40, kind: 'weight', sort: i }));

    const attaraProducts = [
      { name: 'نعناع مجدّف', sub: 'herbs', image: 'p-mint', price: 60, unit: '100 جم', desc: 'أوراق نعناع مجدّفة طبيعية تُستخدم في الشاي العشبي والمشروبات الساخنة.', variants: weights([35, 60, 130, 240, 450]), sales: 142, rating: 4.8, ratingCount: 24, featured: true },
      { name: 'بردقوش سيناوي', sub: 'herbs', image: 'p-marjoram', price: 65, unit: '100 جم', desc: 'بردقوش مجفف بعناية من زراعات شمال سيناء، رائحة عطرية قوية.', variants: weights([35, 65, 140, 260, 480]), sales: 98, rating: 4.7, ratingCount: 18 },
      { name: 'يانسون حب', sub: 'seeds', image: 'p-anise', price: 55, unit: '100 جم', desc: 'يانسون طبيعي يُستخدم في المشروبات الدافئة والمخبوزات.', variants: weights([30, 55, 120, 220, 420]), sales: 76, rating: 4.6, ratingCount: 12 },
      { name: 'كركديه سيناوي', sub: 'herbs', image: 'p-hibiscus', price: 80, unit: '100 جم', desc: 'زهر كركديه مجفف بلون أحمر داكن وطعم غني.', variants: weights([45, 80, 180, 330, 620]), sales: 130, rating: 4.9, ratingCount: 21, discountPrice: 70, featured: true },
      { name: 'بابونج', sub: 'herbs', image: 'p-chamomile', price: 70, unit: '100 جم', desc: 'زهور بابونج مجففة بعناية.', variants: weights([38, 70, 150, 280, 520]), sales: 54, rating: 4.5, ratingCount: 9 },
      { name: 'زعتر جبلي', sub: 'herbs', image: 'p-thyme', price: 55, unit: '100 جم', desc: 'زعتر بري مجفف برائحة قوية من جبال سيناء.', variants: weights([30, 55, 120, 220, 410]), sales: 88, rating: 4.7, ratingCount: 14 },
      { name: 'كمون مطحون', sub: 'spices', image: 'p-cumin', price: 55, unit: '100 جم', desc: 'كمون مطحون طازج من محمص العطارة.', variants: weights([30, 55, 125, 230, 430]), sales: 160, rating: 4.8, ratingCount: 27, featured: true },
      { name: 'فلفل أسود مطحون', sub: 'spices', image: 'p-pepper', price: 95, unit: '100 جم', desc: 'فلفل أسود مطحون درجة أولى.', variants: weights([50, 95, 210, 390, 730]), sales: 92, rating: 4.6, ratingCount: 11 },
      { name: 'كركم مطحون', sub: 'spices', image: 'p-turmeric', price: 60, unit: '100 جم', desc: 'كركم أصفر نقي مطحون حديثًا.', variants: weights([32, 60, 135, 250, 470]), sales: 71, rating: 4.6, ratingCount: 8 },
      { name: 'قرفة مطحونة', sub: 'spices', image: 'p-cinnamon', price: 75, unit: '100 جم', desc: 'قرفة مطحونة عطرية للحلويات والمشروبات.', variants: weights([40, 75, 165, 310, 580]), sales: 64, rating: 4.7, ratingCount: 10, discountPrice: 65 },
      { name: 'بهارات فراخ', sub: 'mixes', image: 'p-chicken-spice', price: 70, unit: '100 جم', desc: 'خلطة بهارات متوازنة للفراخ والدجاج.', variants: weights([38, 70, 155, 290, 540]), sales: 112, rating: 4.5, ratingCount: 15 },
      { name: 'بهارات سمك', sub: 'mixes', image: 'p-fish-spice', price: 70, unit: '100 جم', desc: 'خلطة توابل خاصة للأسماك والمأكولات البحرية.', variants: weights([38, 70, 155, 290, 540]), sales: 67, rating: 4.6, ratingCount: 7 },
      { name: 'سمسم محمص', sub: 'seeds', image: 'p-sesame', price: 65, unit: '100 جم', desc: 'سمسم محمص للخبز والحلويات.', variants: weights([35, 65, 145, 270, 500]), sales: 58, rating: 4.5, ratingCount: 6 },
      { name: 'خلطة الأعشاب السيناوية', sub: 'mixes', image: 'p-sinai-mix', price: 90, unit: '100 جم', desc: 'خلطة أعشاب سيناوية تقليدية منوعة للمشروبات الدافئة.', variants: weights([45, 90, 200, 370, 700]), sales: 121, rating: 4.8, ratingCount: 19, featured: true },
      { name: 'شطة مطحونة', sub: 'spices', image: 'p-cumin', price: 50, unit: '100 جم', desc: 'شطة حمراء مطحونة درجة أولى.', variants: weights([28, 50, 110, 200, 380]), sales: 49, rating: 4.4, ratingCount: 5 },
      { name: 'خلطة محشي', sub: 'mixes', image: 'p-chicken-spice', price: 65, unit: '100 جم', desc: 'خلطة بهارات المحشي الكامل.', variants: weights([35, 65, 145, 270, 500]), sales: 80, rating: 4.6, ratingCount: 9 },
    ].map((p) => ({ ...p, storeId: mA.sid, categoryId: cats.attara.id, subcategoryId: subs.attara[p.sub], origin: 'شمال سيناء', packaging: 'كيس مغلق محكم', stock: 45 }));

    const bottlePrices = (p) => [
      { label: '250 مل', price: p[0] }, { label: '500 مل', price: p[1] }, { label: '750 مل', price: p[2] },
      { label: '1 لتر', price: p[3] }, { label: '2 لتر', price: p[4] }, { label: '5 لتر', price: p[5] },
    ].map((v, i) => ({ ...v, stock: 25, kind: 'size', sort: i }));

    const oliveProducts = [
      { name: 'زيت زيتون بكر ممتاز', sub: 'olive-oil', image: 'p-olive-oil', price: 340, unit: '500 مل', desc: 'زيت زيتون بكر ممتاز معصور على البارد من زيتون بئر العبد، acidity أقل من 0.8%.', variants: bottlePrices([185, 340, 480, 620, 1210, 2850]), sales: 210, rating: 4.9, ratingCount: 38, featured: true, packaging: 'عبوة زجاجية داكنة', productionDate: '2025-11-01', expiryDate: '2027-11-01', images: [img('p-olive-oil'), img('p-olive-oil-cold')] },
      { name: 'زيت زيتون معصور على البارد', sub: 'olive-oil', image: 'p-olive-oil-cold', price: 320, unit: '500 مل', desc: 'زيت زيتون طبيعي 100% معصور على البارد للحفاظ على النكهة.', variants: bottlePrices([175, 320, 455, 590, 1150, 2700]), sales: 176, rating: 4.8, ratingCount: 26, packaging: 'عبوة زجاجية داكنة', productionDate: '2025-11-10', expiryDate: '2027-11-10' },
      { name: 'عبوة هدية زيت زيتون', sub: 'olive-oil', image: 'p-olive-oil-gift', price: 250, unit: '250 مل', desc: 'عبوة صغيرة أنيقة للهدايا مع تغليف خاص.', variants: [{ label: '250 مل', price: 250, stock: 20, kind: 'size', sort: 0 }], sales: 63, rating: 4.7, ratingCount: 8, packaging: 'علبة هدية', discountPrice: 220 },
      { name: 'زيتون أخضر سيناوي', sub: 'olive-products', image: 'p-green-olives', price: 150, unit: 'كجم', desc: 'زيتون أخضر مخلل تحضير منزلي.', variants: [{ label: '500 جم', price: 80, stock: 30, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 150, stock: 30, kind: 'weight', sort: 1 }], sales: 84, rating: 4.6, ratingCount: 11, packaging: 'برطمان زجاجي' },
      { name: 'زيتون أسود متبل', sub: 'olive-products', image: 'p-black-olives', price: 160, unit: 'كجم', desc: 'زيتون أسود متبل بالليمون والزيت.', variants: [{ label: '500 جم', price: 85, stock: 30, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 160, stock: 30, kind: 'weight', sort: 1 }], sales: 61, rating: 4.5, ratingCount: 7, packaging: 'برطمان زجاجي' },
      { name: 'عسل طبيعي سيناوي', sub: 'local', image: 'p-honey', price: 380, unit: 'كجم', desc: 'عسل نحل طبيعي من مناحل سيناء (متعدد الأزهار).', variants: [{ label: '500 جم', price: 200, stock: 20, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 380, stock: 20, kind: 'weight', sort: 1 }], sales: 143, rating: 4.9, ratingCount: 29, featured: true, packaging: 'برطمان زجاجي' },
      { name: 'تمور سيناوية', sub: 'local', image: 'p-dates', price: 95, unit: 'كجم', desc: 'تمور من نخيل سيناء، حلاوة طبيعية.', variants: [{ label: '500 جم', price: 55, stock: 40, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 95, stock: 40, kind: 'weight', sort: 1 }], sales: 117, rating: 4.7, ratingCount: 16, packaging: 'علبة كرتونية', discountPrice: 85 },
      { name: 'صابون زيت الزيتون', sub: 'natural-care', image: 'p-olive-soap', price: 45, unit: 'قطعة 100 جم', desc: 'صابون طبيعي مصنوع من زيت الزيتون السيناوي.', variants: [{ label: 'قطعة', price: 45, stock: 60, kind: 'unit', sort: 0 }, { label: '3 قطع', price: 125, stock: 40, kind: 'unit', sort: 1 }], sales: 95, rating: 4.6, ratingCount: 13, packaging: 'غلاف ورقي طبيعي' },
    ].map((p) => ({ ...p, storeId: mB.sid, categoryId: cats.olive.id, subcategoryId: subs.olive[p.sub], origin: 'شمال سيناء', stock: 25 }));

    const handmadeProducts = [
      { name: 'فستان سيناوي مطرز يدويًا', sub: 'clothes', image: 'p-sinai-dress', price: 1250, unit: 'قطعة', desc: 'فستان تراثي مطرز يدويًا بنقوش سيناوية أصلية. يُصنع حسب الطلب بالمقاس واللون المطلوب.', variants: [{ label: 'S', price: 1250, stock: 3, kind: 'size', sort: 0 }, { label: 'M', price: 1250, stock: 3, kind: 'size', sort: 1 }, { label: 'L', price: 1300, stock: 3, kind: 'size', sort: 2 }, { label: 'XL', price: 1350, stock: 2, kind: 'size', sort: 3 }], colors: 'أحمر,أخضر,أسود,أزرق', sizes: 'S,M,L,XL', madeToOrder: true, prepDays: 7, sales: 24, rating: 4.9, ratingCount: 9, featured: true, stock: 6, packaging: 'كيس قماشي' },
      { name: 'عباية مطرزة', sub: 'clothes', image: 'p-abaya', price: 890, unit: 'قطعة', desc: 'عباية سوداء بتطريز ذهبي وملون عند الأكمام والحاشية.', variants: [{ label: 'M', price: 890, stock: 4, kind: 'size', sort: 0 }, { label: 'L', price: 920, stock: 4, kind: 'size', sort: 1 }, { label: 'XL', price: 950, stock: 3, kind: 'size', sort: 2 }], colors: 'أسود,كحلي', sizes: 'M,L,XL', madeToOrder: true, prepDays: 5, sales: 31, rating: 4.7, ratingCount: 7, stock: 8 },
      { name: 'شنطة مطرزة يدويًا', sub: 'accessories', image: 'p-embroidered-bag', price: 320, unit: 'قطعة', desc: 'شنطة قماشية بتطريز سيناوي يدوي مع شمبريز.', variants: [{ label: 'مقاس واحد', price: 320, stock: 12, kind: 'size', sort: 0 }], colors: 'بيج,أحمر,أخضر', sales: 52, rating: 4.8, ratingCount: 12, stock: 14, discountPrice: 285 },
      { name: 'خدادية مطرزة', sub: 'decor', image: 'p-embroidered-cushion', price: 260, unit: 'قطعة', desc: 'خدادية ديكور بتطريز سيناوي هندسي ومخمل فاخر.', variants: [{ label: '40×40 سم', price: 260, stock: 16, kind: 'size', sort: 0 }, { label: '50×50 سم', price: 320, stock: 10, kind: 'size', sort: 1 }], colors: 'بيج,أخضر,عنابي', sales: 44, rating: 4.7, ratingCount: 10, stock: 22 },
      { name: 'بوكس هدايا سيناوي', sub: 'gifts', image: 'p-gift-box', price: 650, unit: 'بوكس', desc: 'بوكس هدايا يجمع منتجات سيناوية (زيت زيتون 250 مل + أعشاب + تمور + قطعة تطريز) بتغليف هدية.', variants: [{ label: 'بوكس صغير', price: 450, stock: 10, kind: 'size', sort: 0 }, { label: 'بوكس كبير', price: 650, stock: 10, kind: 'size', sort: 1 }], sales: 38, rating: 4.9, ratingCount: 11, stock: 18, featured: true },
      { name: 'ميدالية تذكارية سيناوية', sub: 'gifts', image: 'p-souvenir', price: 75, unit: 'قطعة', desc: 'ميدالية تطريز صغيرة بتصميم النخلة السيناوية، مناسبة كهدية.', variants: [{ label: 'قطعة', price: 75, stock: 50, kind: 'unit', sort: 0 }], sales: 68, rating: 4.6, ratingCount: 8, stock: 60 },
    ].map((p) => ({ ...p, storeId: mC.sid, categoryId: cats.handmade.id, subcategoryId: subs.handmade[p.sub], origin: 'شمال سيناء' }));

    const seafoodProducts = [
      { name: 'سمك دنيس طازج', sub: 'fresh', image: 'p-fresh-fish', price: 220, unit: 'كجم', desc: 'سمك دنيس طازج يوميًا من بحر المتوسط. وزن الكيلو تقريبًا، يمكن تنظيفه وتقطيعه.', variants: [{ label: '1 كجم', price: 220, stock: 25, kind: 'weight', sort: 0 }, { label: '1.5 كجم', price: 330, stock: 15, kind: 'weight', sort: 1 }], cold: true, fishState: 'fresh', cleaned: true, cutting: true, catchSource: 'بحر المتوسط – العريش', availableHours: '6 صباحًا – 8 مساءً', sales: 96, rating: 4.8, ratingCount: 14, featured: true, stock: 30, packaging: 'ثلج + صندوق فوم مبرّد' },
      { name: 'سمك قاروص طازج', sub: 'fresh', image: 'p-fresh-fish', price: 260, unit: 'كجم', desc: 'قاروص طازج من الصيادين مباشرة، يُنظّف حسب طلبك.', variants: [{ label: '1 كجم', price: 260, stock: 20, kind: 'weight', sort: 0 }], cold: true, fishState: 'fresh', cleaned: true, cutting: true, catchSource: 'بحر المتوسط – العريش', availableHours: '6 ص – 8 م', sales: 72, rating: 4.7, ratingCount: 9, stock: 24, packaging: 'ثلج + صندوق فوم مبرّد' },
      { name: 'جمبري طازج', sub: 'fresh', image: 'p-shrimp', price: 420, unit: 'كجم', desc: 'جمبري طازج متوسط الحجم من صيد اليوم.', variants: [{ label: '500 جم', price: 220, stock: 18, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 420, stock: 18, kind: 'weight', sort: 1 }], cold: true, fishState: 'fresh', cleaned: true, catchSource: 'بحر المتوسط – العريش', availableHours: '6 ص – 8 م', sales: 88, rating: 4.8, ratingCount: 12, stock: 22, discountPrice: 385 },
      { name: 'كابوريا طازجة', sub: 'fresh', image: 'p-shrimp', price: 150, unit: 'كجم', desc: 'كابوريا بحرية طازجة.', variants: [{ label: '1 كجم', price: 150, stock: 20, kind: 'weight', sort: 0 }], cold: true, fishState: 'fresh', cleaning: true, catchSource: 'بحر المتوسط – العريش', availableHours: '6 ص – 8 م', sales: 45, rating: 4.5, ratingCount: 6, stock: 20, packaging: 'ثلج + صندوق فوم مبرّد' },
      { name: 'فيليه سمك مجمد', sub: 'frozen', image: 'p-frozen-fillet', price: 165, unit: 'كجم', desc: 'فيليه سمك أبيض مجمد بجودة عالية، جاهز للطهي.', variants: [{ label: '500 جم', price: 90, stock: 30, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 165, stock: 30, kind: 'weight', sort: 1 }], cold: true, fishState: 'frozen', cutting: true, sales: 59, rating: 4.4, ratingCount: 5, stock: 35, packaging: 'تغليف مفرغ مبرّد' },
      { name: 'جمبري مجمد', sub: 'frozen', image: 'p-frozen-fillet', price: 310, unit: 'كجم', desc: 'جمبري مجمد مقشور جاهز للاستخدام.', variants: [{ label: '500 جم', price: 165, stock: 24, kind: 'weight', sort: 0 }, { label: '1 كجم', price: 310, stock: 24, kind: 'weight', sort: 1 }], cold: true, fishState: 'frozen', sales: 41, rating: 4.3, ratingCount: 4, stock: 28 },
      { name: 'سمك متبل جاهز للطهي', sub: 'prepared', image: 'p-prepared-fish', price: 250, unit: 'كجم', desc: 'سمك منظف ومتبل بخلطة توابل الأسماك، جاهز للشوي أو القلي.', variants: [{ label: '1 كجم', price: 250, stock: 16, kind: 'weight', sort: 0 }], cold: true, fishState: 'fresh', cleaned: true, cutting: true, catchSource: 'بحر المتوسط – العريش', availableHours: '6 ص – 8 م', sales: 33, rating: 4.6, ratingCount: 5, stock: 18 },
    ].map((p) => ({ ...p, storeId: mD.sid, categoryId: cats.seafood.id, subcategoryId: subs.seafood[p.sub], origin: 'شمال سيناء' }));

    const allProducts = [...attaraProducts, ...oliveProducts, ...handmadeProducts, ...seafoodProducts];
    const created = allProducts.map((p) => ({ id: addProduct(p), p }));

    // ---------- reviews (real rows for a few rated products) ----------
    const target = created.find((c) => c.p.name === 'نعناع مجدّف');
    run('INSERT INTO product_reviews(product_id,user_id,rating,comment,created_at) VALUES(?,?,?,?,?)', [target.id, cust1, 5, 'ريحة النعناع ممتازة وطازجة، والتغليف محكم.', now()]);
    run('INSERT INTO product_reviews(product_id,user_id,rating,comment,created_at) VALUES(?,?,?,?,?)', [target.id, cust2, 4, 'جودة جيدة وسعر مناسب.', now()]);
    const oil = created.find((c) => c.p.name === 'زيت زيتون بكر ممتاز');
    run('INSERT INTO product_reviews(product_id,user_id,rating,comment,created_at) VALUES(?,?,?,?,?)', [oil.id, cust1, 5, 'أفضل زيت زيتون جربته، طعم أصلي.', now()]);

    // ---------- banners ----------
    const banners = [
      ['من قلب سينا.. لكل مصر', 'منتجات سيناوية أصيلة توصلك لحد باب البيت', 'banner-sinai', '/category/olive', 0],
      ['موسم زيت الزيتون', 'زيت بكر ممتاز معصور على البارد — خصومات حتى 15%', 'banner-olive', '/category/olive', 1],
      ['مشغولات بأيدي سيناوية', 'تطريز يدوي وهدايا تراثية حسب الطلب', 'banner-handmade', '/category/handmade', 2],
      ['طازج من البحر', 'أسماك ومأكولات بحرية بتوصيل مبرّد', 'banner-fish', '/category/seafood', 3],
    ];
    for (const b of banners) {
      run('INSERT INTO banners(title,subtitle,image_url,link,position,is_active,created_at) VALUES(?,?,?,?,?,1,?)', [
        b[0], b[1], img(b[2]), b[3], b[4], now(),
      ]);
    }

    // ---------- coupons ----------
    const y = new Date();
    const ends = new Date(y.getTime() + 90 * 864e5).toISOString();
    run("INSERT INTO coupons(code,type,value,min_order,max_discount,usage_limit,used_count,starts_at,ends_at,is_active,created_at) VALUES('SINA10','percent',10,200,100,500,0,?,?,1,?)", [y.toISOString(), ends, now()]);
    run("INSERT INTO coupons(code,type,value,min_order,max_discount,usage_limit,used_count,starts_at,ends_at,is_active,created_at) VALUES('JOZOUR50','fixed',50,400,NULL,200,0,?,?,1,?)", [y.toISOString(), ends, now()]);

    // ---------- FAQ / home content ----------
    setSetting('faq', [
      { q: 'ما هي مناطق التوصيل المتاحة؟', a: 'نوصّل حاليًا لكل مدن محافظات شمال سيناء (العريش، الشيخ زويد، رفح، بئر العبد، الحسنة، نخل) وبعض محافظات مصر. تُحدد المناطق ورسوم التوصيل تلقائيًا عند إدخال عنوانك.' },
      { q: 'كيف تُحسب رسوم التوصيل؟', a: 'تُحسب رسوم التوصيل حسب منطقتك لكل طلب فرعي (لكل متجر). تظهر الرسوم بوضوح قبل تأكيد الطلب.' },
      { q: 'كيف أدفع؟', a: 'الدفع عند الاستلام متاح حاليًا لكل الطلبات. الدفع الإلكتروني عبر بوابة معتمدة سيتم تفعيله قريبًا.' },
      { q: 'هل الأسماك تصل طازجة؟', a: 'نعم، تُنقل الأسماك في صناديق مبرّدة بالثلج، ولا نقبل طلبات الأسماك إلا في المناطق التي تدعم سلسلة التبريد.' },
      { q: 'كيف يتم إرجاع طلب؟', a: 'يمكنك تقديم شكوى من صفحة "الدعم الفني" خلال 24 ساعة من الاستلام، وسيراجعها فريق جذور.' },
      { q: 'كيف أسجل كتاجر؟', a: 'اختر "إنشاء حساب تاجر" وأدخل بيانات متجرك. يظهر المتجر للعملاء بعد موافقة الإدارة.' },
    ]);
    setSetting('announcement', 'توصيل مجاني للطلبات فوق 600 جنيه داخل مدينة العريش');
    return true;
  });
  return true;
}

export const DEMO_CREDENTIALS = {
  admin: { email: 'admin@jozour.com', password: PW.admin },
  customer: { email: 'ahmed@jozour.com', password: PW.customer },
  merchant: { email: 'attara@jozour.com', password: PW.merchant },
  delivery: { email: 'mandoub@jozour.com', password: PW.delivery },
};

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const { initDb } = await import('./db.js');
  await initDb();
  const done = await seedIfEmpty();
  console.log(done ? 'seed complete' : 'database already has users, seed skipped');
}
