import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, dateAr, money, qs } from '../api.js';
import { Empty, Field, ImageUploader, Loader, Modal, NavTabs, StatusChip, useToast } from '../ui.jsx';

/* ---------------- helpers ---------------- */
const LABELS = {
  sales_total: 'إجمالي المبيعات', total_sales: 'إجمالي المبيعات', gross_sales: 'إجمالي المبيعات',
  net_total: 'صافي المستحقات', net_sales: 'صافي المستحقات', net_earnings: 'صافي الأرباح',
  commission_total: 'إجمالي العمولات', commissions_total: 'إجمالي العمولات', commission_rate: 'نسبة العمولة %',
  balance: 'الرصيد المتاح', available_balance: 'الرصيد المتاح للطلب', withdrawn_total: 'إجمالي المسحوب',
  weekly_orders: 'طلبات آخر 7 أيام', weekly_sales: 'مبيعات آخر 7 أيام', monthly_orders: 'طلبات الشهر', monthly_sales: 'مبيعات الشهر',
  new_orders: 'طلبات جديدة', active_orders: 'طلبات قيد التنفيذ', total_orders: 'إجمالي الطلبات', delivered_orders: 'طلبات مكتملة',
  active_products: 'منتجات منشورة', pending_products: 'منتجات قيد المراجعة', low_stock: 'منتجات أوشكت على النفاد', total_products: 'إجمالي المنتجات',
  count: 'العدد', qty: 'الكمية', sales: 'المبيعات', orders: 'الطلبات', amount: 'المبلغ', fee: 'العمولة',
};
const MONEY_HINT = /sales|total$|balance|amount|commission|earnings|net|fee|gross|withdrawn|price|profit|revenue|dues|discounts/i;
const fmt = (k, v) => {
  if (/rate|percent/i.test(k)) return `${v}%`;
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  if (MONEY_HINT.test(k) && !/count|orders|products|stock/i.test(k)) return money(n);
  return n.toLocaleString('ar-EG');
};

export function AutoStats({ data, labels = LABELS, skip = [] }) {
  const entries = Object.entries(data || {}).filter(([k, v]) =>
    !skip.includes(k) && !/_(at|date)$/i.test(k) && !/^(id|user_id|merchant_id|store_id|category_id|main_category_id|plan|status|email|phone|name)$/i.test(k) &&
    (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))))
  );
  if (!entries.length) return null;
  return (
    <div className="stats-grid">
      {entries.map(([k, v]) => (
        <div className="stat-card" key={k}>
          <div className="stat-label">{labels[k] || k}</div>
          <div className="stat-value">{fmt(k, v)}</div>
        </div>
      ))}
    </div>
  );
}

export function AutoTable({ rows, empty = 'لا توجد بيانات', cols }) {
  if (!rows || !rows.length) return <p className="muted">{empty}</p>;
  const keys = cols ? cols.map((c) => c.key) : Object.keys(rows[0]).filter((k) => !['addresses', 'items', 'variants', 'images', 'subcategories', 'features'].includes(k));
  const label = cols ? Object.fromEntries(cols.map((c) => [c.key, c.label])) : LABELS;
  const show = (k, v) => {
    if (v === null || v === undefined) return '—';
    if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
    if (typeof v === 'number') return /(_at$)|(date)|days|fee|total|price|amount|sales|subtotal|commission|net|qty/i.test(k) && !/count|stock/i.test(k) ? money(v) : fmt(k, v);
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return dateAr(s);
    return s.length > 70 ? `${s.slice(0, 68)}…` : s;
  };
  const isMoney = (k) => /fee|total|price|amount|sales|subtotal|commission|net|balance|earnings/i.test(k) && !/count|rate/i.test(k);
  const showCell = (k, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'نعم' : 'لا';
    if (typeof v === 'number') return isMoney(k) ? money(v) : fmt(k, v);
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return dateAr(s);
    if (isMoney(k) && Number.isFinite(Number(s)) && s.trim() !== '') return money(Number(s));
    return s.length > 60 ? `${s.slice(0, 58)}…` : s;
  };
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>{keys.map((k) => <th key={k}>{label[k] || k}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? i}>
              {keys.map((k) => <td key={k}>{showCell(k, r[k])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Money({ v }) { return <>{money(v || 0)}</>; }

/* ---------------- Profile form ---------------- */
function StoreProfileForm({ profile, cats, onSaved, submitLabel, notice }) {
  const toast = useToast();
  const m = profile.merchant || {};
  const [form, setForm] = useState({
    store_name: m.store_name || profile.store?.name || '',
    logo_url: m.logo_url || profile.store?.logo_url || '',
    description: m.description || profile.store?.description || '',
    main_category_id: m.main_category_id || m.category_id || profile.store?.category_id || '',
    contact_phone: m.contact_phone || '',
    governorate: m.governorate || '',
    city: m.city || '',
    address: m.address || '',
    activity_proof: m.activity_proof || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (!form.store_name.trim()) return toast('اسم المتجر مطلوب');
    if (!form.main_category_id) return toast('اختر القسم الرئيسي للمتجر');
    setBusy(true);
    try {
      const out = await api('/merchant/profile', { method: 'PUT', body: form });
      onSaved(out);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="card pad" style={{ maxWidth: 760 }}>
      {notice}
      {m.rejection_reason ? <div className="alert err">سبب الرفض السابق: {m.rejection_reason}</div> : null}
      <h2 style={{ marginTop: 0 }}>بيانات المتجر</h2>
      <form onSubmit={submit}>
        <Field label="اسم المتجر"><input className="input" value={form.store_name} onChange={set('store_name')} /></Field>
        <Field label="شعار المتجر">
          <ImageUploader multiple={false} value={form.logo_url ? [form.logo_url] : []} onChange={(v) => setForm((f) => ({ ...f, logo_url: v[0] || '' }))} />
        </Field>
        <Field label="القسم الرئيسي">
          <select className="input" value={form.main_category_id} onChange={set('main_category_id')}>
            <option value="">— اختر القسم —</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}{c.commission_rate != null ? ` (عمولة ${c.commission_rate}%)` : ''}</option>)}
          </select>
        </Field>
        <Field label="وصف المتجر"><textarea className="input" rows={3} value={form.description} onChange={set('description')} /></Field>
        <div className="row-2">
          <Field label="هاتف التواصل"><input className="input" value={form.contact_phone} onChange={set('contact_phone')} /></Field>
          <Field label="المحافظة"><input className="input" value={form.governorate} onChange={set('governorate')} /></Field>
        </div>
        <div className="row-2">
          <Field label="المدينة"><input className="input" value={form.city} onChange={set('city')} /></Field>
          <Field label="عنوان المحل"><input className="input" value={form.address} onChange={set('address')} /></Field>
        </div>
        <Field label="إثبات النشاط (رابط صورة / بيان السجل)">
          <textarea className="input" rows={2} value={form.activity_proof} onChange={set('activity_proof')} placeholder="اكتب بيانات السجل التجاري أو ارفع رابط الصورة" />
        </Field>
        <button className="btn" disabled={busy}>{busy ? 'جاري الحفظ…' : submitLabel}</button>
      </form>
    </div>
  );
}

/* ---------------- Dashboard ---------------- */
function MerchantDashboard({ onGo }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  useEffect(() => { api('/merchant/dashboard').then(setD).catch((e) => toast(e.message)); }, []);
  if (!d) return <Loader />;
  const counts = d.counts || {};
  return (
    <div>
      <AutoStats data={d} skip={['store', 'merchant', 'counts', 'subscription', 'plan', 'weekly_sales', 'weekly_orders']} />
      <AutoStats data={counts} />
      {d.subscription ? (
        <div className="card pad" style={{ marginTop: 14 }}>
          <strong>الاشتراك الحالي: </strong>{d.subscription.plan || d.subscription.name || 'مجاني'}
          {d.subscription.expires_at ? <> — ينتهي في {dateAr(d.subscription.expires_at)}</> : null}
        </div>
      ) : null}
      <div className="row-actions" style={{ marginTop: 16 }}>
        <button className="btn" onClick={() => onGo('products')}>إدارة المنتجات</button>
        <button className="btn ghost" onClick={() => onGo('orders')}>الطلبات الجديدة</button>
        <button className="btn ghost" onClick={() => onGo('finance')}>المالية والسحب</button>
      </div>
    </div>
  );
}

/* ---------------- Products ---------------- */
const EMPTY_PRODUCT = {
  name: '', description: '', category_id: '', subcategory_id: '', price: '', discount_price: '', unit_label: 'كيلو', stock: 10,
  origin: '', brand: '', packaging: '', production_date: '', expiry_date: '',
  is_cold_chain: false, fish_state: 'fresh', cleaned_option: false, cutting_available: false, catch_source: '', available_hours: '',
  is_made_to_order: false, prep_days: 3, colors: '', sizes: '', images: [], variants: [],
};

function ProductForm({ cats, initial, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => {
    if (!initial) return EMPTY_PRODUCT;
    const t = initial;
    return {
      ...EMPTY_PRODUCT, ...t,
      discount_price: t.discount_price ?? '',
      category_id: t.category_id ?? '',
      subcategory_id: t.subcategory_id ?? '',
      colors: Array.isArray(t.colors) ? t.colors.join('، ') : (t.colors || ''),
      sizes: Array.isArray(t.sizes) ? t.sizes.join('، ') : (t.sizes || ''),
      images: t.images || [],
      variants: (t.variants || []).map((v) => ({ label: v.label || '', price: v.price ?? '', stock: v.stock ?? 0, kind: v.kind || 'weight' })),
    };
  });
  const [busy, setBusy] = useState(false);
  const catId = String(form.category_id || '');
  const cat = cats.find((c) => String(c.id) === catId);
  const slug = cat?.slug || initial?.category_slug || '';
  const subs = cat?.subcategories || initial?.subcategories || [];
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const setVariant = (i, k, v) => setForm((f) => ({ ...f, variants: f.variants.map((row, idx) => (idx === i ? { ...row, [k]: v } : row)) }));
  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast('اسم المنتج مطلوب');
    if (!form.category_id) return toast('اختر القسم');
    if (!(Number(form.price) >= 0) || form.price === '') return toast('أدخل سعرًا صحيحًا');
    if (!form.images.length) return toast('أضف صورة واحدة على الأقل للمنتج');
    setBusy(true);
    const body = {
      ...form,
      price: Number(form.price),
      discount_price: form.discount_price === '' || form.discount_price === null ? null : Number(form.discount_price),
      stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
      prep_days: form.prep_days === '' ? null : Number(form.prep_days),
      variants: form.variants.filter((v) => v.label).map((v) => ({ ...v, price: Number(v.price) || 0, stock: Math.floor(Number(v.stock) || 0) })),
      production_date: form.production_date || null,
      expiry_date: form.expiry_date || null,
    };
    try {
      if (initial?.id) await api(`/merchant/products/${initial.id}`, { method: 'PUT', body });
      else await api('/merchant/products', { method: 'POST', body });
      toast(initial?.id ? 'تم تحديث المنتج' : 'تم إضافة المنتج وسيظهر بعد موافقة الإدارة');
      onSaved();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={initial?.id ? 'تعديل المنتج' : 'إضافة منتج جديد'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="اسم المنتج"><input className="input" value={form.name} onChange={set('name')} /></Field>
        <div className="row-2">
          <Field label="القسم">
            <select className="input" value={form.category_id} onChange={set('category_id')}>
              <option value="">— اختر القسم —</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="التصنيف الفرعي">
            <select className="input" value={form.subcategory_id} onChange={set('subcategory_id')}>
              <option value="">— اختر التصنيف —</option>
              {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="الوصف"><textarea className="input" rows={3} value={form.description} onChange={set('description')} /></Field>
        <div className="row-3">
          <Field label="السعر (ج.م)"><input className="input" type="number" step="0.01" min="0" value={form.price} onChange={set('price')} /></Field>
          <Field label="سعر بعد الخصم (اختياري)"><input className="input" type="number" step="0.01" min="0" value={form.discount_price} onChange={set('discount_price')} /></Field>
          <Field label="الكمية المتاحة"><input className="input" type="number" min="0" value={form.stock} onChange={set('stock')} /></Field>
        </div>
        <div className="row-2">
          <Field label="وحدة البيع" hint="مثال: كيلو، 250 جم، لتر، قطعة">
            <input className="input" value={form.unit_label} onChange={set('unit_label')} />
          </Field>
          <Field label="بلد المنشأ"><input className="input" value={form.origin} onChange={set('origin')} placeholder="شمال سيناء" /></Field>
        </div>
        <Field label="صور المنتج">
          <ImageUploader value={form.images} onChange={(v) => setForm((f) => ({ ...f, images: v }))} />
        </Field>
        <Field label="أوزان / أحجام / خيارات بأسعار مختلفة (اختياري)">
          {form.variants.map((v, i) => (
            <div className="row-4" key={i} style={{ marginBottom: 6 }}>
              <input className="input" placeholder="الاسم (مثال: 250 جم)" value={v.label} onChange={(e) => setVariant(i, 'label', e.target.value)} />
              <input className="input" type="number" placeholder="السعر" value={v.price} onChange={(e) => setVariant(i, 'price', e.target.value)} />
              <input className="input" type="number" placeholder="المخزون" value={v.stock} onChange={(e) => setVariant(i, 'stock', e.target.value)} />
              <button type="button" className="btn ghost sm" onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, idx) => idx !== i) }))}>حذف</button>
            </div>
          ))}
          <button type="button" className="btn ghost sm" onClick={() => setForm((f) => ({ ...f, variants: [...f.variants, { label: '', price: '', stock: 0, kind: 'weight' }] }))}>+ إضافة خيار</button>
        </Field>
        {slug === 'fish' || form.is_cold_chain ? (
          <div className="card pad" style={{ marginBottom: 12 }}>
            <strong>خصائص الأسماك والمأكولات البحرية</strong>
            <label className="check"><input type="checkbox" checked={!!form.is_cold_chain} onChange={set('is_cold_chain')} /> يتطلب سلسلة تبريد</label>
            <div className="row-2">
              <Field label="حالة المنتج">
                <select className="input" value={form.fish_state} onChange={set('fish_state')}>
                  <option value="fresh">طازج</option>
                  <option value="frozen">مجمد</option>
                  <option value="prepared">مجهّز</option>
                </select>
              </Field>
              <Field label="مكان الصيد / المصدر"><input className="input" value={form.catch_source} onChange={set('catch_source')} /></Field>
            </div>
            <div className="row-2">
              <label className="check"><input type="checkbox" checked={!!form.cleaned_option} onChange={set('cleaned_option')} /> متاح تنظيف</label>
              <label className="check"><input type="checkbox" checked={!!form.cutting_available} onChange={set('cutting_available')} /> متاح تقطيع</label>
            </div>
            <Field label="مواعيد التوفر"><input className="input" value={form.available_hours} onChange={set('available_hours')} placeholder="يوميًا 6 ص - 10 م" /></Field>
          </div>
        ) : null}
        {slug === 'handmade' || form.is_made_to_order ? (
          <div className="card pad" style={{ marginBottom: 12 }}>
            <strong>خصائص المنتجات اليدوية</strong>
            <label className="check"><input type="checkbox" checked={!!form.is_made_to_order} onChange={set('is_made_to_order')} /> يُصنع حسب الطلب</label>
            <div className="row-2">
              <Field label="مدة التجهيز (أيام)"><input className="input" type="number" min="1" value={form.prep_days} onChange={set('prep_days')} /></Field>
              <Field label="الألوان المتاحة" hint="افصل بينها بفاصلة"><input className="input" value={form.colors} onChange={set('colors')} /></Field>
            </div>
            <Field label="المقاسات المتاحة" hint="افصل بينها بفاصلة"><input className="input" value={form.sizes} onChange={set('sizes')} /></Field>
          </div>
        ) : null}
        <div className="row-2">
          <Field label="العلامة / الصانع"><input className="input" value={form.brand} onChange={set('brand')} /></Field>
          <Field label="طريقة التعبئة"><input className="input" value={form.packaging} onChange={set('packaging')} /></Field>
        </div>
        <div className="row-2">
          <Field label="تاريخ الإنتاج"><input className="input" type="date" value={form.production_date || ''} onChange={set('production_date')} /></Field>
          <Field label="تاريخ انتهاء الصلاحية"><input className="input" type="date" value={form.expiry_date || ''} onChange={set('expiry_date')} /></Field>
        </div>
        <div className="row-actions">
          <button className="btn" disabled={busy}>{busy ? 'جاري الحفظ…' : (initial?.id ? 'حفظ التعديلات' : 'إضافة المنتج')}</button>
          <button type="button" className="btn ghost" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}

function MerchantProducts({ cats }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null); // {} = new
  const load = useCallback(async () => { try { const d = await api('/merchant/products'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const del = async (p) => {
    if (!window.confirm(`حذف المنتج «${p.name}»؟`)) return;
    try { await api(`/merchant/products/${p.id}`, { method: 'DELETE' }); toast('تم حذف المنتج'); load(); } catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setEdit({})}>+ إضافة منتج جديد</button>
      </div>
      {!items.length ? <Empty icon="📦" title="لا توجد منتجات بعد" text="أضف منتجك الأول وسيظهر للعملاء بعد موافقة الإدارة." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>المنتج</th><th>السعر</th><th>المخزون</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      {p.images?.[0] ? <img src={p.images[0]} alt="" style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover' }} /> : null}
                      <div>
                        <div style={{ fontWeight: 700 }}>{p.name}</div>
                        <div className="muted" style={{ fontSize: 12 }}>{p.unit_label || ''}</div>
                      </div>
                    </div>
                  </td>
                  <td>{p.discount_price ? <><b>{money(p.discount_price)}</b> <s className="muted">{money(p.price)}</s></> : money(p.price)}</td>
                  <td>{p.stock ?? 0}</td>
                  <td><StatusChip status={p.status} /></td>
                  <td>
                    <div className="row-actions">
                      <button className="btn ghost sm" onClick={() => setEdit(p)}>تعديل</button>
                      <button className="btn ghost sm danger" onClick={() => del(p)}>حذف</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit ? <ProductForm cats={cats} initial={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} /> : null}
    </div>
  );
}

/* ---------------- Orders ---------------- */
const ORDER_FILTERS = [
  { key: '', label: 'الكل' },
  { key: 'pending_merchant', label: 'بانتظار الموافقة' },
  { key: 'accepted', label: 'مقبولة' },
  { key: 'preparing', label: 'قيد التجهيز' },
  { key: 'ready', label: 'جاهزة' },
  { key: 'out_for_delivery', label: 'خرجت للتوصيل' },
  { key: 'delivered', label: 'مسلّمة' },
  { key: 'rejected', label: 'مرفوضة' },
  { key: 'cancelled', label: 'ملغاة' },
];

function MerchantOrders() {
  const toast = useToast();
  const [filter, setFilter] = useState('');
  const [items, setItems] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const load = useCallback(async () => {
    try { const d = await api(`/merchant/orders${filter ? qs({ status: filter }) : ''}`); setItems(d.items || []); }
    catch (e) { toast(e.message); }
  }, [filter]);
  useEffect(() => { setItems(null); load(); }, [load]);
  const act = async (o, action, body) => {
    try { await api(`/merchant/orders/${o.id}/${action}`, { method: 'POST', body: body || {} }); toast('تم تحديث حالة الطلب'); load(); }
    catch (e) { toast(e.message); }
  };
  const submitReject = async () => {
    if (!reason.trim()) return toast('اكتب سبب الرفض');
    await act(rejecting, 'reject', { reason });
    setRejecting(null); setReason('');
  };
  return (
    <div>
      <NavTabs tabs={ORDER_FILTERS} current={filter} onChange={setFilter} />
      {!items ? <Loader /> : !items.length ? <Empty icon="🧾" title="لا توجد طلبات" text="ستظهر هنا طلبات العملاء التي تشمل منتجات متجرك." /> : (
        <div className="stack">
          {items.map((o) => (
            <div className="card pad" key={o.id}>
              <div className="row-between">
                <div>
                  <div style={{ fontWeight: 800 }}>طلب #{o.order_code || o.order_id || o.id}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{dateAr(o.created_at)}</div>
                </div>
                <StatusChip status={o.status} />
              </div>
              <div className="divider" />
              <div className="row-2">
                <div>
                  <div className="muted" style={{ fontSize: 13 }}>بيانات العميل</div>
                  <div>{o.customer_name || o.customer?.name || '—'}</div>
                  <div className="muted" style={{ fontSize: 14 }}>{o.customer_phone || o.phone || ''}</div>
                </div>
                <div>
                  <div className="muted" style={{ fontSize: 13 }}>عنوان التوصيل</div>
                  <div style={{ fontSize: 14 }}>{[o.governorate || o.address?.governorate, o.city || o.address?.city, o.area || o.address?.area].filter(Boolean).join(' - ')}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{o.details || o.address?.details || o.address_text || ''}</div>
                </div>
              </div>
              <div className="divider" />
              {(o.items || o.order_items || []).map((it, i) => (
                <div key={i} className="row-between" style={{ padding: '4px 0', fontSize: 14 }}>
                  <span>{it.product_name} {it.variant_label ? `(${it.variant_label})` : ''} {it.unit_label ? `- ${it.unit_label}` : ''} × {it.qty}</span>
                  <span>{money(it.line_total ?? it.total)}</span>
                </div>
              ))}
              <div className="divider" />
              <div className="row-between" style={{ fontSize: 14 }}>
                <span className="muted">صافي مستحقك: <b>{money(o.merchant_net ?? o.net_amount ?? o.subtotal ?? o.total)}</b></span>
                {o.commission_amount != null ? <span className="muted">عمولة التطبيق: {money(o.commission_amount)}</span> : null}
              </div>
              {o.rejection_reason ? <div className="alert err">سبب الرفض: {o.rejection_reason}</div> : null}
              <div className="row-actions" style={{ marginTop: 10 }}>
                {['pending_merchant', 'new', 'pending'].includes(o.status) && (
                  <>
                    <button className="btn" onClick={() => act(o, 'accept')}>قبول الطلب</button>
                    <button className="btn ghost danger" onClick={() => { setRejecting(o); setReason(''); }}>رفض الطلب</button>
                  </>
                )}
                {o.status === 'accepted' && <button className="btn" onClick={() => act(o, 'preparing')}>بدء التجهيز</button>}
                {o.status === 'preparing' && <button className="btn" onClick={() => act(o, 'ready')}>جاهز للاستلام</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {rejecting ? (
        <Modal title="رفض الطلب" onClose={() => setRejecting(null)}>
          <Field label="سبب الرفض">
            <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: الكمية غير متوفرة حاليًا" />
          </Field>
          <div className="row-actions">
            <button className="btn danger" onClick={submitReject}>تأكيد الرفض</button>
            <button className="btn ghost" onClick={() => setRejecting(null)}>تراجع</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* ---------------- Custom requests ---------------- */
function MerchantCustom() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [offer, setOffer] = useState(null);
  const [of, setOf] = useState({ offer_price: '', prep_days: '', merchant_note: '' });
  const load = useCallback(async () => { try { const d = await api('/merchant/custom'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const sendOffer = async () => {
    if (!(Number(of.offer_price) > 0)) return toast('أدخل سعرًا صحيحًا للعرض');
    try {
      await api(`/merchant/custom/${offer.id}/offer`, { method: 'POST', body: { offer_price: Number(of.offer_price), prep_days: Number(of.prep_days) || undefined, merchant_note: of.merchant_note } });
      toast('تم إرسال العرض للعميل'); setOffer(null); load();
    } catch (e) { toast(e.message); }
  };
  const setStatus = async (c, status) => {
    try { await api(`/merchant/custom/${c.id}/status`, { method: 'POST', body: { status } }); toast('تم التحديث'); load(); }
    catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="🪡" title="لا توجد طلبات مخصصة" text="طلبات التصنيع حسب الطلب من العملاء ستظهر هنا." />;
  return (
    <div className="stack">
      {items.map((c) => (
        <div className="card pad" key={c.id}>
          <div className="row-between">
            <div>
              <div style={{ fontWeight: 800 }}>{c.product_name || c.product?.name || `طلب مخصص #${c.id}`}</div>
              <div className="muted" style={{ fontSize: 13 }}>{dateAr(c.created_at)} · العميل: {c.customer_name || '—'} {c.customer_phone ? `(${c.customer_phone})` : ''}</div>
            </div>
            <StatusChip status={c.status} />
          </div>
          <div className="divider" />
          <div className="muted" style={{ fontSize: 14 }}>
            {[c.size && `المقاس: ${c.size}`, c.color && `اللون: ${c.color}`, c.design && `التصميم: ${c.design}`, c.quantity && `الكمية: ${c.quantity}`].filter(Boolean).join(' · ')}
          </div>
          {c.details ? <p style={{ margin: '6px 0 0' }}>{c.details}</p> : null}
          {c.offer_price ? <div style={{ marginTop: 8 }}>العرض المقدّم: <b>{money(c.offer_price)}</b>{c.prep_days ? ` · مدة التنفيذ ${c.prep_days} يوم` : ''}</div> : null}
          <div className="row-actions" style={{ marginTop: 10 }}>
            {(!c.offer_price || ['pending', 'new'].includes(c.status)) && (
              <button className="btn" onClick={() => { setOffer(c); setOf({ offer_price: c.offer_price || '', prep_days: c.prep_days || '', merchant_note: '' }); }}>{c.offer_price ? 'تعديل العرض' : 'تقديم عرض سعر'}</button>
            )}
            {c.status === 'accepted' && <button className="btn" onClick={() => setStatus(c, 'in_production')}>بدء التنفيذ</button>}
            {c.status === 'in_production' && <button className="btn" onClick={() => setStatus(c, 'completed')}>تم الاكتمال</button>}
          </div>
        </div>
      ))}
      {offer ? (
        <Modal title="عرض سعر للطلب المخصص" onClose={() => setOffer(null)}>
          <Field label="السعر المقترح (ج.م)"><input className="input" type="number" min="0" step="0.01" value={of.offer_price} onChange={(e) => setOf({ ...of, offer_price: e.target.value })} /></Field>
          <Field label="مدة التنفيذ (أيام)"><input className="input" type="number" min="1" value={of.prep_days} onChange={(e) => setOf({ ...of, prep_days: e.target.value })} /></Field>
          <Field label="ملاحظات للعميل"><textarea className="input" rows={2} value={of.merchant_note} onChange={(e) => setOf({ ...of, merchant_note: e.target.value })} /></Field>
          <div className="row-actions">
            <button className="btn" onClick={sendOffer}>إرسال العرض</button>
            <button className="btn ghost" onClick={() => setOffer(null)}>إلغاء</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* ---------------- Zones ---------------- */
function MerchantZones() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/merchant/zones').then((d) => { setData(d); setSel(d.selected || []); }).catch((e) => toast(e.message));
  }, []);
  if (!data) return <Loader />;
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const save = async () => {
    setBusy(true);
    try { await api('/merchant/zones', { method: 'PUT', body: { zone_ids: sel } }); toast('تم حفظ مناطق التوصيل'); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card pad">
      <h2 style={{ marginTop: 0 }}>مناطق التوصيل المتاحة لمتجرك</h2>
      <p className="muted">حدّد المناطق التي يستطيع متجرك التوصيل إليها.</p>
      <div className="zones-grid">
        {(data.zones || []).map((z) => (
          <label className="check zone-check" key={z.id}>
            <input type="checkbox" checked={sel.includes(z.id)} onChange={() => toggle(z.id)} />
            <span>{z.governorate} — {z.city} — {z.area}<span className="muted"> · {money(z.fee)}</span></span>
          </label>
        ))}
      </div>
      <button className="btn" style={{ marginTop: 12 }} onClick={save} disabled={busy}>{busy ? 'جاري الحفظ…' : 'حفظ مناطق التوصيل'}</button>
    </div>
  );
}

/* ---------------- Finance ---------------- */
function MerchantFinance() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [form, setForm] = useState({ amount: '', note: '' });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setD(await api('/merchant/finance')); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Loader />;
  const s = d.summary || {};
  const min = d.min_withdrawal || 200;
  const submit = async (e) => {
    e.preventDefault();
    if (!(Number(form.amount) >= min)) return toast(`أقل مبلغ للسحب ${money(min)}`);
    setBusy(true);
    try { await api('/merchant/withdrawals', { method: 'POST', body: { amount: Number(form.amount), note: form.note } }); toast('تم إرسال طلب السحب'); setForm({ amount: '', note: '' }); load(); }
    catch (err) { toast(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <AutoStats data={s} />
      <div className="card pad">
        <h2 style={{ marginTop: 0 }}>طلب سحب المستحقات</h2>
        <p className="muted">الحد الأدنى للسحب {money(min)} — يتم تحويل المبلغ بعد موافقة الإدارة.</p>
        <form onSubmit={submit} className="row-3">
          <Field label="المبلغ المطلوب"><input className="input" type="number" min={min} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="ملاحظة (اختياري)"><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="رقم المحفظة / الحساب البنكي" /></Field>
          <div style={{ alignSelf: 'end' }}><button className="btn" disabled={busy}>{busy ? '…' : 'إرسال طلب السحب'}</button></div>
        </form>
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>طلبات السحب</h3>
        <AutoTable rows={d.withdrawals} cols={[{ key: 'id', label: '#' }, { key: 'amount', label: 'المبلغ' }, { key: 'status', label: 'الحالة' }, { key: 'note', label: 'ملاحظة' }, { key: 'admin_note', label: 'رد الإدارة' }, { key: 'created_at', label: 'التاريخ' }]} empty="لا توجد طلبات سحب" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>آخر العمولات</h3>
        <AutoTable rows={d.commissions} cols={[{ key: 'sub_order_id', label: 'طلب' }, { key: 'amount', label: 'العمولة' }, { key: 'rate', label: 'النسبة' }, { key: 'status', label: 'الحالة' }, { key: 'created_at', label: 'التاريخ' }]} empty="لا توجد عمولات بعد" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>الحركات المالية</h3>
        <AutoTable rows={d.transactions} empty="لا توجد حركات مالية" />
      </div>
    </div>
  );
}

/* ---------------- Reports ---------------- */
function MerchantReports() {
  const toast = useToast();
  const [d, setD] = useState(null);
  useEffect(() => { api('/merchant/reports').then(setD).catch((e) => toast(e.message)); }, []);
  if (!d) return <Loader />;
  return (
    <div className="stack">
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>المبيعات اليومية</h3>
        <AutoTable rows={d.daily} cols={[{ key: 'day', label: 'اليوم' }, { key: 'orders', label: 'عدد الطلبات' }, { key: 'sales', label: 'المبيعات' }]} empty="لا توجد مبيعات" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>المبيعات الأسبوعية</h3>
        <AutoTable rows={d.weekly} cols={[{ key: 'week', label: 'الأسبوع' }, { key: 'orders', label: 'عدد الطلبات' }, { key: 'sales', label: 'المبيعات' }]} empty="لا توجد مبيعات" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>المبيعات الشهرية</h3>
        <AutoTable rows={d.monthly} cols={[{ key: 'month', label: 'الشهر' }, { key: 'orders', label: 'عدد الطلبات' }, { key: 'sales', label: 'المبيعات' }]} empty="لا توجد مبيعات" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>أكثر المنتجات مبيعًا</h3>
        <AutoTable rows={d.top_products} cols={[{ key: 'product_name', label: 'المنتج' }, { key: 'qty', label: 'الكمية المباعة' }, { key: 'sales', label: 'إجمالي المبيعات' }]} empty="لا توجد بيانات" />
      </div>
    </div>
  );
}

/* ---------------- Promotions / subscription / services ---------------- */
function MerchantPromotions() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [products, setProducts] = useState([]);
  const [reqs, setReqs] = useState({ items: [], catalog: [] });
  const [form, setForm] = useState({ type: 'store', days: 7, product_id: '' });
  const [svc, setSvc] = useState({ service_type: '', details: '' });
  const load = useCallback(async () => {
    try {
      const [prom, prods, sr] = await Promise.all([api('/merchant/promotions'), api('/merchant/products'), api('/merchant/service-requests')]);
      setD(prom); setProducts(prods.items || []); setReqs(sr);
    } catch (e) { toast(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Loader />;
  const prices = d.prices || {};
  const plans = d.plans || [];
  const submitPromo = async (e) => {
    e.preventDefault();
    try {
      await api('/merchant/promotions', { method: 'POST', body: { type: form.type, days: Number(form.days), product_id: form.type === 'product' ? Number(form.product_id) : undefined } });
      toast('تم إرسال طلب التمييز للمراجعة'); load();
    } catch (err) { toast(err.message); }
  };
  const subscribe = async (plan) => {
    try { await api('/merchant/subscriptions', { method: 'POST', body: { plan } }); toast('تم تفعيل الاشتراك'); load(); }
    catch (e) { toast(e.message); }
  };
  const sendReq = async (e) => {
    e.preventDefault();
    if (!svc.service_type) return toast('اختر نوع الخدمة');
    try { await api('/merchant/service-requests', { method: 'POST', body: svc }); toast('تم إرسال طلب الخدمة'); setSvc({ service_type: '', details: '' }); load(); }
    catch (err) { toast(err.message); }
  };
  return (
    <div className="stack">
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>ترويج المتجر أو المنتجات</h3>
        <p className="muted">إعلان المتجر: {money(prices.store ?? prices.store_per_day ?? 0)} / يوم · إعلان منتج: {money(prices.product ?? prices.product_per_day ?? 0)} / يوم</p>
        <form onSubmit={submitPromo} className="row-3">
          <Field label="نوع الإعلان">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="store">المتجر كله (متجر مميز)</option>
              <option value="product">منتج محدد (منتج مميز)</option>
            </select>
          </Field>
          {form.type === 'product' && (
            <Field label="المنتج">
              <select className="input" value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })}>
                <option value="">— اختر المنتج —</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="المدة (أيام)"><input className="input" type="number" min="1" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></Field>
          <div style={{ alignSelf: 'end' }}><button className="btn">إرسال طلب التمييز</button></div>
        </form>
        <div className="divider" />
        <h4>طلبات التمييز</h4>
        <AutoTable rows={d.items} cols={[{ key: 'type', label: 'النوع' }, { key: 'product_name', label: 'المنتج' }, { key: 'days', label: 'الأيام' }, { key: 'amount', label: 'المبلغ' }, { key: 'status', label: 'الحالة' }, { key: 'created_at', label: 'التاريخ' }]} empty="لا توجد طلبات" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>باقات الاشتراك للمتجار</h3>
        {plans.length ? (
          <div className="stats-grid">
            {plans.map((p) => (
              <div className="stat-card" key={p.key || p.name}>
                <div className="stat-label">{p.name}</div>
                <div className="stat-value">{money(p.price || 0)}</div>
                <div className="muted" style={{ fontSize: 13, margin: '6px 0' }}>{p.days ? `${p.days} يوم` : ''} {Array.isArray(p.features) ? p.features.join(' · ') : (p.features || '')}</div>
                <button className="btn sm" onClick={() => subscribe(p.key || p.name)}>اشترك</button>
              </div>
            ))}
          </div>
        ) : <p className="muted">لا توجد باقات اشتراك مُعرّفة حاليًا.</p>}
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>خدمات التجار (تصوير / تغليف / تسويق)</h3>
        <form onSubmit={sendReq} className="row-3">
          <Field label="الخدمة المطلوبة">
            <select className="input" value={svc.service_type} onChange={(e) => setSvc({ ...svc, service_type: e.target.value })}>
              <option value="">— اختر الخدمة —</option>
              {(reqs.catalog || []).map((c) => <option key={c.key || c.service || c} value={c.key || c.service || c}>{c.name || c.label || c.service || c}</option>)}
              <option value="photography">تصوير المنتجات</option>
              <option value="packaging">تغليف المنتجات</option>
              <option value="marketing">تسويق رقمي</option>
            </select>
          </Field>
          <Field label="تفاصيل الطلب"><input className="input" value={svc.details} onChange={(e) => setSvc({ ...svc, details: e.target.value })} /></Field>
          <div style={{ alignSelf: 'end' }}><button className="btn">إرسال الطلب</button></div>
        </form>
        <div className="divider" />
        <AutoTable rows={reqs.items} cols={[{ key: 'service_type', label: 'الخدمة' }, { key: 'details', label: 'التفاصيل' }, { key: 'status', label: 'الحالة' }, { key: 'price', label: 'التكلفة' }, { key: 'created_at', label: 'التاريخ' }]} empty="لا توجد طلبات خدمات" />
      </div>
    </div>
  );
}

/* ---------------- Reviews ---------------- */
function MerchantReviews() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  useEffect(() => { api('/merchant/reviews').then((d) => setItems(d.items || [])).catch((e) => toast(e.message)); }, []);
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="⭐" title="لا توجد تقييمات بعد" text="تقييمات العملاء لمنتجاتك ستظهر هنا." />;
  return (
    <div className="stack">
      {items.map((r) => (
        <div className="card pad" key={r.id}>
          <div className="row-between">
            <strong>{r.product_name || r.product?.name || 'منتج'}</strong>
            <span className="stars">{'★'.repeat(Number(r.rating) || 0)}{'☆'.repeat(5 - (Number(r.rating) || 0))}</span>
          </div>
          <div className="muted" style={{ fontSize: 13 }}>{r.customer_name || 'عميل'} · {dateAr(r.created_at)}</div>
          {r.comment ? <p style={{ margin: '8px 0 0' }}>{r.comment}</p> : null}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Root ---------------- */
const TABS = [
  { key: 'dashboard', label: 'لوحة المعلومات' },
  { key: 'products', label: 'المنتجات' },
  { key: 'orders', label: 'الطلبات' },
  { key: 'custom', label: 'الطلبات المخصصة' },
  { key: 'zones', label: 'مناطق التوصيل' },
  { key: 'finance', label: 'المالية والسحب' },
  { key: 'reports', label: 'التقارير' },
  { key: 'promotions', label: 'الترويج والخدمات' },
  { key: 'reviews', label: 'التقييمات' },
  { key: 'profile', label: 'بيانات المتجر' },
];

export default function MerchantApp() {
  const toast = useToast();
  const [profile, setProfile] = useState(null);
  const [cats, setCats] = useState([]);
  const [tab, setTab] = useState('dashboard');
  useEffect(() => {
    Promise.all([api('/merchant/profile'), api('/categories', { auth: false })])
      .then(([p, c]) => { setProfile(p); setCats(c.categories || []); })
      .catch((e) => toast(e.message));
  }, []);
  if (!profile) return <div style={{ padding: 40 }}><Loader /></div>;
  const m = profile.merchant || {};
  if (m.status === 'suspended') {
    return <Empty icon="⛔" title="تم إيقاف المتجر" text="حساب المتجر موقوف حاليًا. تواصل مع إدارة جذور لإعادة التفعيل." />;
  }
  if (m.status !== 'approved') {
    return (
      <div>
        <div className="dash-head">
          <div>
            <h1 style={{ margin: 0 }}>{m.store_name || 'متجري'}</h1>
            <p className="muted" style={{ margin: '4px 0 0' }}>لوحة التاجر — خطوة أخيرة قبل نشر المتجر</p>
          </div>
        </div>
        <div className="alert" style={{ background: 'var(--beige)', color: 'var(--ink)', marginBottom: 12 }}>
          {m.status === 'rejected'
            ? 'تم رفض طلب متجرك — يمكنك تعديل البيانات وإعادة الإرسال للمراجعة.'
            : 'متجرك قيد مراجعة الإدارة. أكمل بيانات المتجر وسنراجعها قبل ظهور منتجاتك للعملاء.'}
        </div>
        <StoreProfileForm profile={profile} cats={cats} onSaved={(p) => { setProfile(p); toast('تم إرسال طلبك للمراجعة'); }} submitLabel={m.status === 'rejected' ? 'إعادة إرسال الطلب' : 'إرسال للمراجعة'} />
      </div>
    );
  }
  return (
    <div>
      <div className="dash-head">
        <div>
          <h1 style={{ margin: 0 }}>{profile.store?.name || m.store_name}</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            لوحة التاجر · {profile.category?.name ? `قسم ${profile.category.name}` : 'متجر موثّق'}
            {profile.category?.commission_rate != null ? ` · عمولة القسم ${profile.category.commission_rate}%` : ''}
          </p>
        </div>
      </div>
      <NavTabs tabs={TABS} current={tab} onChange={setTab} />
      {tab === 'dashboard' && <MerchantDashboard onGo={setTab} />}
      {tab === 'products' && <MerchantProducts cats={cats} />}
      {tab === 'orders' && <MerchantOrders />}
      {tab === 'custom' && <MerchantCustom />}
      {tab === 'zones' && <MerchantZones />}
      {tab === 'finance' && <MerchantFinance />}
      {tab === 'reports' && <MerchantReports />}
      {tab === 'promotions' && <MerchantPromotions />}
      {tab === 'reviews' && <MerchantReviews />}
      {tab === 'profile' && (
        <StoreProfileForm profile={profile} cats={cats} onSaved={(p) => { setProfile(p); toast('تم حفظ بيانات المتجر'); }} submitLabel="حفظ بيانات المتجر" />
      )}
    </div>
  );
}
