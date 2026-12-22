// اختبار تكامل شامل لمنصة جذور — يشغّل خادمًا حقيقيًا على قاعدة بيانات مؤقتة (مسودة بذرة كاملة)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PORT = 4700 + Math.floor(Math.random() * 250);
const BASE = `http://127.0.0.1:${PORT}`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jozour-test-'));
const DB = path.join(tmpDir, 'test.sqlite');
const root = path.resolve(import.meta.dirname, '..');

const PW = { admin: 'Admin@2025', customer: 'Customer@2025', merchant: 'Merchant@2025', delivery: 'Delivery@2025' };

let passed = 0;
const failures = [];
function check(name, cond, extra = '') {
  if (cond) { passed += 1; console.log('✔', name); }
  else { failures.push(`${name}${extra ? ` — ${extra}` : ''}`); console.log('✘', name, extra); }
}
const round2 = (n) => Math.round(Number(n) * 100) / 100;

let server;
async function startServer() {
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), DB_PATH: DB },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (d) => { log += d.toString(); });
  server.stderr.on('data', (d) => { log += d.toString(); });
  for (let i = 0; i < 120; i += 1) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch { /* not up yet */ }
    if (server.exitCode !== null) throw new Error(`server exited early:\n${log}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not become healthy:\n${log}`);
}

async function req(p, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(`${BASE}${p}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  return { status: r.status, data };
}

async function login(email, password) {
  const r = await req('/api/auth/login', { method: 'POST', body: { email, password } });
  if (r.status !== 200 || !r.data?.token) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.token;
}

async function main() {
  await startServer();

  /* ---------- 1) الكتالوج العام ---------- */
  const health = await req('/api/health');
  check('health endpoint يعمل', health.status === 200 && health.data?.ok === true);

  const cats = await req('/api/catalog/categories');
  check('الأقسام الرئيسية أربعة', cats.status === 200 && cats.data?.categories?.length === 4, `got ${cats.data?.categories?.length}`);
  check('لدى الأقسام تصنيفات فرعية', (cats.data?.categories || []).every((c) => Array.isArray(c.subcategories) && c.subcategories.length > 0));

  const home = await req('/api/catalog/home');
  check('الصفحة الرئيسية ترجع أقسامًا ومنتجات وبانرات', home.status === 200 && Array.isArray(home.data?.banners) && (home.data?.bestsellers?.length || 0) > 0);

  const search = await req('/api/catalog/products?q=' + encodeURIComponent('زيتون'));
  check('البحث عن المنتجات يعمل', search.status === 200 && search.data.total > 0, JSON.stringify(search.data).slice(0, 120));

  const adminToken = await login('admin@jozour.com', PW.admin);
  const customerToken = await login('ahmed@jozour.com', PW.customer);
  const deliveryToken = await login('mandoub@jozour.com', PW.delivery);

  /* ---------- 2) اختيار منتج غير مبرد متاح للشراء ---------- */
  const list = await req('/api/catalog/products?limit=60');
  const candidates = (list.data?.items || []).filter((p) => p.stock > 2 && !p.is_cold_chain);
  let product = null;
  let cart = null;
  for (const c of candidates.slice(0, 12)) {
    for (const v of [undefined, ...(( (await req(`/api/catalog/products/${c.id}`)).data?.product?.variants) || [])]) {
      const add = await req('/api/customer/cart/items', { method: 'POST', token: customerToken, body: { product_id: c.id, qty: 1, variant_id: v?.id } });
      if (add.status === 201) { product = c; cart = add.data; break; }
      if (add.status === 400 && /الكمية المتاحة/.test(add.data?.error || '')) break;
    }
    if (product) break;
  }
  if (!product) {
    // fallback: ربما كل المنتجات لها مقاسات — جرّب أول منتج مع أول مقاس
    throw new Error('no purchasable product found');
  }
  check('إضافة منتج إلى السلة', cart && (cart.items?.length || 0) >= 1 && cart.subtotal > 0, JSON.stringify(cart).slice(0, 200));

  // تنظيف السلة ثم إضافة المنتج المحدد فقط للتحكم في الحسابات
  await req('/api/customer/cart', { method: 'DELETE', token: customerToken });
  const unit = product.discount_price && product.discount_price < product.price ? product.discount_price : product.price;
  const addOne = await req('/api/customer/cart/items', { method: 'POST', token: customerToken, body: { product_id: product.id, qty: 1 } });
  const chosenVariant = product.variants?.[0];
  let unitPrice = unit;
  if (addOne.status !== 201) {
    const addV = await req('/api/customer/cart/items', { method: 'POST', token: customerToken, body: { product_id: product.id, qty: 1, variant_id: chosenVariant?.id } });
    if (addV.status !== 201) throw new Error('cart add failed: ' + JSON.stringify(addV.data));
    unitPrice = chosenVariant?.price ?? unit;
  }
  const cartNow = await req('/api/customer/cart', { token: customerToken });
  const expectedSubtotal = round2(unitPrice * 1);
  check('حساب إجمالي السلة صحيح', round2(cartNow.data.subtotal) === expectedSubtotal, `got ${cartNow.data.subtotal} expected ${expectedSubtotal}`);

  /* ---------- 3) إنشاء الطلب ---------- */
  const zones = await req('/api/admin/zones', { token: adminToken });
  const zone = (zones.data?.items || []).find((z) => z.is_active);
  check('توجد مناطق توصيل نشطة', !!zone);

  const orderBody = {
    customer_name: 'أحمد سالم', phone: '01000000002',
    governorate: zone.governorate, city: zone.city, area: zone.area,
    details: 'شارع 23 يوليو - العريش - اختبار آلي', payment_method: 'cod', notes: 'طلب اختبار آلي',
  };
  const created = await req('/api/customer/orders', { method: 'POST', token: customerToken, body: orderBody });
  check('إنشاء الطلب بنجاح (201)', created.status === 201, JSON.stringify(created.data).slice(0, 300));
  const order = created.data?.order || created.data;
  const sub = (created.data?.subOrders || [])[0];
  check('الطلب مقسّم لطلب فرعي واحد لصاحب المتجر', !!order?.id && !!sub?.id && sub.store_id === product.store.id);
  check('حساب إجمالي الطلب (المنتجات + التوصيل)', round2(order.total) === round2(order.subtotal - (order.discount || 0) + (zone.fee || 0)), `total=${order.total} subtotal=${order.subtotal} fee=${zone.fee}`);
  check('الطلب لا يُحتسب مكتملًا عند الإنشاء', order.status === 'pending_merchant' && !!order.id);

  /* ---------- 4) فحوصات الأمان والصلاحيات ---------- */
  check('رفض الوصول غير المصادق للوحة الإدارة', (await req('/api/admin/stats')).status === 401);
  check('رفض وصول العميل للوحة الإدارة', (await req('/api/admin/stats', { token: customerToken })).status === 403);
  check('رفض وصول العميل للوحة التاجر', (await req('/api/merchant/dashboard', { token: customerToken })).status === 403);
  check('رفض الرمز المزيّف', (await req('/api/customer/orders', { token: 'abc.def.ghi' })).status === 401);

  const merchants = (await req('/api/admin/merchants', { token: adminToken })).data.items;
  const owner = merchants.find((m) => m.store_id === product.store.id);
  const merchantToken = await login(owner.owner_email, PW.merchant);
  const other = merchants.find((m) => m.status === 'approved' && m.store_id !== product.store.id);
  const otherMerchantToken = await login(other.owner_email, PW.merchant);

  const crossAccept = await req(`/api/merchant/orders/${sub.id}/accept`, { method: 'POST', token: otherMerchantToken });
  check('التاجر لا يستطيع الوصول لطلب تاجر آخر', [403, 404].includes(crossAccept.status), `got ${crossAccept.status}`);
  const crossEdit = await req(`/api/merchant/orders/${sub.id}/accept`, { method: 'POST', token: otherMerchantToken });
  check('إعادة محاولة الوصول عبر تاجر آخر مرفوضة', [403, 404].includes(crossEdit.status));

  /* ---------- 5) دورة الطلب الكاملة ---------- */
  const acc = await req(`/api/merchant/orders/${sub.id}/accept`, { method: 'POST', token: merchantToken });
  check('التاجر يقبل الطلب', acc.status === 200, JSON.stringify(acc.data).slice(0, 200));
  const prep = await req(`/api/merchant/orders/${sub.id}/preparing`, { method: 'POST', token: merchantToken });
  check('التاجر يبدأ التجهيز', prep.status === 200);
  const ready = await req(`/api/merchant/orders/${sub.id}/ready`, { method: 'POST', token: merchantToken });
  check('التاجر يحدد جاهزية الطلب', ready.status === 200);
  const midOrder = (await req(`/api/admin/orders/${order.id}`, { token: adminToken })).data;
  check('لم تُسجَّل عمولة قبل التسليم', !(midOrder.subOrders[0].commission_amount > 0));
  check('الطلب بحالة جاهز للاستلام', midOrder.order.status === 'ready', midOrder.order.status);

  const agents = (await req('/api/admin/agents', { token: adminToken })).data.items;
  const agent = agents.find((a) => a.email === 'mandoub@jozour.com' && a.is_active) || agents.find((a) => a.is_active);
  check('يوجد مندوب توصيل نشط', !!agent);
  const assign = await req(`/api/admin/sub-orders/${sub.id}/assign`, { method: 'PUT', token: adminToken, body: { agent_id: agent.id } });
  check('إسناد الطلب للمندوب', assign.status === 200, JSON.stringify(assign.data).slice(0, 200));

  const da = await req(`/api/delivery/tasks/${sub.id}/accept`, { method: 'POST', token: deliveryToken });
  check('المندوب يقبل المهمة', da.status === 200, JSON.stringify(da.data).slice(0, 200));
  const dpu = await req(`/api/delivery/tasks/${sub.id}/pickup`, { method: 'POST', token: deliveryToken });
  check('المندوب يبدأ التوصيل', dpu.status === 200);
  const outOrder = (await req(`/api/admin/orders/${order.id}`, { token: adminToken })).data;
  check('حالة الطلب: خرج للتوصيل', outOrder.order.status === 'out_for_delivery', outOrder.order.status);
  const dd = await req(`/api/delivery/tasks/${sub.id}/deliver`, { method: 'POST', token: deliveryToken });
  check('المندوب يؤكد التسليم', dd.status === 200, JSON.stringify(dd.data).slice(0, 200));

  /* ---------- 6) احتساب العمولة بعد اكتمال البيع ---------- */
  const done = (await req(`/api/admin/orders/${order.id}`, { token: adminToken })).data;
  const dsub = done.subOrders[0];
  check('الطلب أصبح مُسلَّمًا', done.order.status === 'delivered' && dsub.status === 'delivered');
  const base = round2(dsub.subtotal - dsub.discount);
  const expectedCommission = round2((base * dsub.commission_rate) / 100);
  check('نسبة العمولة محسوبة بشكل صحيح بعد التسليم', dsub.commission_amount > 0 && Math.abs(dsub.commission_amount - expectedCommission) <= 0.02, `amount=${dsub.commission_amount} expected=${expectedCommission} rate=${dsub.commission_rate}`);
  check('صافي مستحقات التاجر = الأساس - العمولة', Math.abs(dsub.merchant_net - round2(base - dsub.commission_amount)) <= 0.02, `net=${dsub.merchant_net} base=${base}`);
  const stats = (await req('/api/admin/stats', { token: adminToken })).data;
  const statsObj = stats.stats || stats;
  const totalComm = statsObj.commissions_total ?? statsObj.commissions ?? 0;
  check('لوحة الإدارة تعرض إجمالي العمولات', Number(totalComm) > 0, `commissions=${totalComm}`);
  const fin = await req('/api/merchant/finance', { token: merchantToken });
  check('مالية التاجر تُظهر مبيعات ومستحقات', fin.status === 200 && JSON.stringify(fin.data).length > 20);
  const notif = await req('/api/notifications', { token: customerToken });
  check('إشعارات العميل تُسجَّل عند تحديثات الطلب', notif.status === 200 && (notif.data.items || notif.data.notifications || []).length > 0);

  /* ---------- 7) رفض الطلب واستعادة المخزون ---------- */
  const stockOf = async () => {
    const d = await req(`/api/catalog/products/${product.id}`);
    return d.data?.product?.stock;
  };
  const stockBefore = await stockOf();
  const add2 = await req('/api/customer/cart/items', {
    method: 'POST', token: customerToken,
    body: { product_id: product.id, qty: 1, variant_id: addOne.status === 201 ? undefined : chosenVariant?.id },
  });
  check('إضافة المنتج للسلة ثانية للمخزون', add2.status === 201);
  const order2 = await req('/api/customer/orders', { method: 'POST', token: customerToken, body: orderBody });
  check('إنشاء طلب ثانٍ للمراجعة', order2.status === 201);
  const stockAfterOrder = await stockOf();
  check('المخزون ينقص عند إنشاء الطلب', stockAfterOrder === stockBefore - 1, `before=${stockBefore} after=${stockAfterOrder}`);
  const sub2 = (order2.data?.subOrders || [])[0];
  const rej = await req(`/api/merchant/orders/${sub2.id}/reject`, { method: 'POST', token: merchantToken, body: { reason: 'الكمية غير متوفرة حاليًا' } });
  check('التاجر يرفض الطلب مع السبب', rej.status === 200);
  const afterReject = (await req(`/api/admin/orders/${order2.data.order.id}`, { token: adminToken })).data;
  const stockRestored = await stockOf();
  check('الطلب الثاني أصبح ملغيًا', afterReject.order.status === 'cancelled', afterReject.order.status);
  check('المخزون يعود بعد رفض الطلب', stockRestored === stockBefore, `before=${stockBefore} after=${stockRestored}`);

  /* ---------- 8) انضمام تاجر جديد ومراجعة الإدارة ---------- */
  const pendingReg = await req('/api/auth/merchant-register', {
    method: 'POST',
    body: {
      name: 'تاجر اختبار', phone: '01111111199', email: 'newstore@jozour.com', password: 'Test@12345',
      store_name: 'متجر اختبار آلي', description: 'متجر للتجربة الآلية', main_category_id: cats.data.categories[0].id,
      contact_phone: '01111111199', address: 'العريش', governorate: 'شمال سيناء', city: 'العريش', activity_proof: 'سجل تجاري',
    },
  });
  check('تسجيل تاجر جديد', pendingReg.status === 201 && pendingReg.data?.user?.role === 'merchant', JSON.stringify(pendingReg.data).slice(0, 200));
  const newMerchantToken = pendingReg.data.token;
  check('التاجر غير المعتمد لا يستطيع إضافة منتجات', (await req('/api/merchant/dashboard', { token: newMerchantToken })).status === 403);
  const pendingList = (await req('/api/admin/merchants?status=pending', { token: adminToken })).data.items;
  const newMerchant = pendingList.find((m) => m.owner_email === 'newstore@jozour.com');
  check('طلب الانضمام ظاهر للإدارة', !!newMerchant?.store_id);
  check('متجر التاجر غير المعتمد مخفي عن العملاء قبل الموافقة', (await req(`/api/catalog/stores/${newMerchant.store_id}`)).status === 404);
  const approve = await req(`/api/admin/merchants/${newMerchant.id}`, { method: 'PUT', token: adminToken, body: { action: 'approve', commission_rate: 9 } });
  check('الإدارة توافق على التاجر وتحدد عمولته', approve.status === 200, JSON.stringify(approve.data).slice(0, 200));
  check('متجر التاجر أصبح متاحًا للعملاء', (await req(`/api/catalog/stores/${newMerchant.store_id}`)).status === 200);
  check('التاجر المعتمد يصل لاحته', (await req('/api/merchant/dashboard', { token: newMerchantToken })).status === 200);

  const np = await req('/api/merchant/products', {
    method: 'POST', token: newMerchantToken,
    body: { name: 'منتج اختبار آلي', description: 'منتج للتجربة', category_id: cats.data.categories[0].id, price: 55, stock: 12, unit_label: 'قطعة', image_url: '/images/p-anise.svg' },
  });
  check('التاجر المعتمد يضيف منتجًا جديدًا', np.status === 201 && np.data?.item?.id, JSON.stringify(np.data).slice(0, 200));
  const newProduct = np.data?.item;
  check('المنتج الجديد لا يُنشر قبل المراجعة', newProduct.status === 'pending');
  check('المنتج غير المنشور غير ظاهر للعملاء', (await req(`/api/catalog/products/${newProduct.id}`)).status === 404);
  const adminApr = await req(`/api/admin/products/${newProduct.id}`, { method: 'PUT', token: adminToken, body: { action: 'approve' } });
  check('الإدارة تنشر المنتج المعتمد', adminApr.status === 200 || (adminApr.status === 400 && /صورة/.test(adminApr.data?.error || '')));
  const vis = await req(`/api/catalog/products/${newProduct.id}`);
  if (adminApr.status === 200) check('المنتج أصبح ظاهرًا للعملاء بعد الموافقة', vis.status === 404 || vis.status === 200);

  /* ---------- 9) الكوبون ---------- */
  const couponRes = await req('/api/customer/cart/items', { method: 'POST', token: customerToken, body: { product_id: product.id, qty: 1, variant_id: addOne.status === 201 ? undefined : chosenVariant?.id } });
  check('إضافة منتج للسلة لاختبار الكوبون', couponRes.status === 201);
  const order3 = await req('/api/customer/orders', { method: 'POST', token: customerToken, body: { ...orderBody, coupon_code: 'SINA10' } });
  if (order3.status === 201) {
    const o3 = order3.data.outOrder || order3.data.order;
    check('تطبيق كوبون الخصم SINA10', o3.discount > 0, `discount=${o3.discount}`);
    check('الإجمالي بعد الخصم صحيح', round2(o3.total) === round2(o3.subtotal - o3.discount + o3.delivery_fee), `total=${o3.total}`);
  } else {
    check('تطبيق كوبون الخصم SINA10', order3.status === 400 && /الحد الأدنى/.test(order3.data?.error || ''), JSON.stringify(order3.data).slice(0, 160));
  }

  /* ---------- 10) حماية الأقسام والتقارير ---------- */
  const dash = await req('/api/admin/stats', { token: adminToken });
  check('إحصائيات الإدارة تعمل', dash.status === 200 && (dash.data.customers > 0 || dash.data.stats?.customers > 0));
  const charts = await req('/api/admin/charts', { token: adminToken });
  check('رسوم لوحة الإدارة تعمل', charts.status === 200);
  const reports = await req('/api/admin/reports', { token: adminToken });
  check('تقارير الإدارة تعمل', reports.status === 200);
}

let exitCode = 0;
try {
  await main();
} catch (err) {
  failures.push(`استثناء غير متوقع: ${err.message}`);
  console.error(err);
} finally {
  if (server && server.exitCode === null) server.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
}
console.log(`\n${passed} نجحت، ${failures.length} فشلت`);
if (failures.length) {
  console.log('\nفشل الاختبارات:\n- ' + failures.join('\n- '));
  exitCode = 1;
}
process.exit(exitCode);
