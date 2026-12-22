import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, money } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Empty, Field, Loader, useCart, useToast } from '../ui.jsx';

/* ---------------- Cart ---------------- */
export function CartPage() {
  const [cart, setCart] = useState(null);
  const [code, setCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useCart();
  const toast = useToast();
  const nav = useNavigate();

  const load = async () => {
    try {
      setCart(await api('/customer/cart'));
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  useEffect(() => { load(); }, []);

  const changeQty = async (item, qty) => {
    if (qty < 1) return remove(item);
    try {
      const next = await api(`/customer/cart/items/${item.id}`, { method: 'PATCH', body: { qty } });
      setCart(next); refresh(); setCoupon(null);
    } catch (e) { toast(e.message, 'error'); }
  };
  const remove = async (item) => {
    try {
      const next = await api(`/customer/cart/items/${item.id}`, { method: 'DELETE' });
      setCart(next); refresh(); setCoupon(null);
      toast('تم حذف المنتج من السلة');
    } catch (e) { toast(e.message, 'error'); }
  };
  const clear = async () => {
    try { setCart(await api('/customer/cart', { method: 'DELETE' })); refresh(); setCoupon(null); } catch (e) { toast(e.message, 'error'); }
  };
  const applyCoupon = async () => {
    if (!code.trim()) return;
    setBusy(true);
    try {
      const r = await api('/customer/coupons/validate', { method: 'POST', body: { code, subtotal: cart.subtotal } });
      setCoupon(r); toast(`تم تطبيق الخصم: ${money(r.discount)}`);
    } catch (e) { setCoupon(null); toast(e.message, 'error'); } finally { setBusy(false); }
  };

  if (!cart) return <div className="container page"><Loader /></div>;
  if (!cart.items.length) {
    return (
      <div className="container page">
        <Empty icon="🛒" title="سلة التسوق فارغة" text="ابدأ بتصفح منتجات جذور السيناوية وأضف ما يعجبك."
          action={<Link className="btn btn-primary" to="/">تصفح المنتجات</Link>} />
      </div>
    );
  }
  const discount = coupon?.discount || 0;

  return (
    <div className="container page">
      <div className="page-head"><h1>سلة التسوق</h1><button className="btn btn-ghost" onClick={clear}>تفريغ السلة</button></div>
      <div className="cart-layout">
        <div className="stack">
          {cart.groups.map((g) => (
            <div className="card pad" key={g.store_id}>
              <div className="row between">
                <Link to={`/stores/${g.store_id}`} className="store-line">
                  {g.store_logo ? <img src={g.store_logo} alt="" /> : null}<strong>{g.store_name}</strong>
                </Link>
                <span className="muted">إجمالي المتجر: {money(g.subtotal)}</span>
              </div>
              <div className="stack" style={{ marginTop: 12 }}>
                {g.items.map((it) => (
                  <div className="cart-item" key={it.id}>
                    <img src={it.image || '/images/placeholder.svg'} alt={it.product_name} />
                    <div className="cart-item-info">
                      <Link to={`/products/${it.product_id}`}><strong>{it.product_name}</strong></Link>
                      <div className="muted small">
                        {[it.variant_label, it.unit_label, it.options_label].filter(Boolean).join(' • ') || 'العبوة الأساسية'}
                      </div>
                      {!it.available && <div className="warn-text">غير متاح بالكمية المطلوبة حاليًا (المتاح: {it.available_stock})</div>}
                      <div className="muted small">سعر الوحدة: {money(it.unit_price)}</div>
                    </div>
                    <div className="qty">
                      <button onClick={() => changeQty(it, it.qty - 1)} aria-label="تقليل">−</button>
                      <span>{it.qty}</span>
                      <button onClick={() => changeQty(it, it.qty + 1)} aria-label="زيادة">+</button>
                    </div>
                    <div className="cart-line-total">{money(it.line_total)}</div>
                    <button className="icon-btn" onClick={() => remove(it)} aria-label="حذف">🗑️</button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <aside className="card pad summary">
          <h3>ملخص الطلب</h3>
          <div className="sum-row"><span>عدد المنتجات</span><span>{cart.count}</span></div>
          <div className="sum-row"><span>إجمالي المنتجات</span><span>{money(cart.subtotal)}</span></div>
          <div className="sum-row"><span>رسوم التوصيل</span><span className="muted">تُحسب في صفحة الدفع حسب المنطقة ({cart.groups.length} شحنة)</span></div>
          {coupon && <div className="sum-row ok-text"><span>خصم ({coupon.code})</span><span>− {money(discount)}</span></div>}
          <div className="coupon-row">
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود الخصم" />
            <button className="btn btn-outline" onClick={applyCoupon} disabled={busy}>تطبيق</button>
          </div>
          {cart.hasUnavailable && <div className="warn-text">لديك منتجات غير متاحة بالكمية المطلوبة، عدّل الكمية للمتابعة.</div>}
          <button className="btn btn-primary block" disabled={cart.hasUnavailable} onClick={() => nav('/checkout', { state: { coupon } })}>
            متابعة الدفع
          </button>
        </aside>
      </div>
    </div>
  );
}

/* ---------------- Checkout ---------------- */
export function CheckoutPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { refresh } = useCart();
  const [cart, setCart] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [zones, setZones] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [form, setForm] = useState({ customer_name: user?.name || '', phone: user?.phone || '', governorate: '', city: '', area: '', details: '', payment_method: 'cod', notes: '', coupon_code: '' });
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [saveAddr, setSaveAddr] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [c, a, z] = await Promise.all([api('/customer/cart'), api('/customer/addresses'), api('/delivery-zones', { auth: false })]);
        if (!c.items.length) { nav('/cart'); return; }
        setCart(c); setAddresses(a.items);
        setZones(z.zones);
        const def = a.items.find((x) => x.is_default) || a.items[0];
        if (def) pickAddress(def.id, a.items);
        setForm((f) => ({ ...f, coupon_code: history.state?.usr?.coupon?.code || '' }));
      } catch (e) { toast(e.message, 'error'); }
    })();
  }, []);

  const pickAddress = (id, list = addresses) => {
    setAddressId(String(id));
    const ad = list.find((x) => String(x.id) === String(id));
    if (ad) setForm((f) => ({ ...f, governorate: ad.governorate, city: ad.city, area: ad.area, details: ad.details, phone: ad.phone || f.phone }));
  };

  const govs = useMemo(() => [...new Set(zones.map((z) => z.governorate))], [zones]);
  const cities = useMemo(() => [...new Set(zones.filter((z) => z.governorate === form.governorate).map((z) => z.city))], [zones, form.governorate]);
  const areas = useMemo(() => zones.filter((z) => z.governorate === form.governorate && z.city === form.city), [zones, form.governorate, form.city]);
  const zone = zones.find((z) => z.governorate === form.governorate && z.city === form.city && z.area === form.area);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const calc = useMemo(() => {
    if (!cart) return null;
    const subtotal = cart.subtotal;
    const fee = zone ? Number(zone.fee) * cart.groups.length : 0;
    const discount = 0;
    return { subtotal, fee, total: subtotal + fee - discount, eta: zone?.eta_hours };
  }, [cart, zone]);

  if (result) {
    return (
      <div className="container page">
        <div className="card pad center success-box">
          <div className="big-emoji">🎉</div>
          <h1>تم تأكيد طلبك بنجاح</h1>
          <p className="muted">رقم الطلب: <strong>{result.order.code}</strong></p>
          <p>سيصل طلبك إلى التاجر/التجار للموافقة عليه، وستصلك إشعارات بكل تحديث.</p>
          <div className="row center gap">
            <Link className="btn btn-primary" to={`/orders/${result.order.id}`}>متابعة الطلب</Link>
            <Link className="btn btn-outline" to="/">العودة للرئيسية</Link>
          </div>
        </div>
      </div>
    );
  }
  if (!cart) return <div className="container page"><Loader /></div>;

  const submit = async (e) => {
    e.preventDefault();
    if (!form.governorate || !form.city || !form.area || !form.details) return toast('اختر منطقة التوصيل وأكمل تفاصيل العنوان', 'error');
    if (!form.phone) return toast('أدخل رقم الهاتف', 'error');
    setSaving(true);
    try {
      if (saveAddr && !addressId) {
        await api('/customer/addresses', { method: 'POST', body: { label: 'عنوان التوصيل', governorate: form.governorate, city: form.city, area: form.area, details: form.details, phone: form.phone, is_default: addresses.length === 0 } });
      }
      const payload = { ...form };
      if (addressId) payload.address_id = Number(addressId);
      const r = await api('/customer/orders', { method: 'POST', body: payload });
      refresh();
      setResult(r);
    } catch (err) {
      toast(err.message, 'error');
    } finally { setSaving(false); }
  };

  return (
    <div className="container page">
      <div className="page-head"><h1>إتمام الطلب</h1></div>
      <form className="checkout-layout" onSubmit={submit}>
        <div className="stack">
          <div className="card pad">
            <h3>1. بيانات التوصيل</h3>
            {addresses.length > 0 && (
              <Field label="اختر عنوانًا محفوظًا">
                <select value={addressId} onChange={(e) => pickAddress(e.target.value)}>
                  <option value="">— إدخال عنوان جديد —</option>
                  {addresses.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.governorate} / {a.city} / {a.area}</option>)}
                </select>
              </Field>
            )}
            <div className="grid-2">
              <Field label="الاسم الكامل"><input value={form.customer_name} onChange={set('customer_name')} required /></Field>
              <Field label="رقم الهاتف"><input value={form.phone} onChange={set('phone')} required inputMode="tel" /></Field>
            </div>
            <div className="grid-3">
              <Field label="المحافظة">
                <select value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value, city: '', area: '', details: '' })} required>
                  <option value="">اختر المحافظة</option>
                  {govs.map((g) => <option key={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="المدينة">
                <select value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value, area: '', details: '' })} required disabled={!form.governorate}>
                  <option value="">اختر المدينة</option>
                  {cities.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="المنطقة">
                <select value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value, details: '' })} required disabled={!form.city}>
                  <option value="">اختر المنطقة</option>
                  {areas.map((a) => <option key={a.id} value={a.area}>{a.area} {a.supports_cold_chain ? '(تدعم سلسلة تبريد)' : ''}</option>)}
                </select>
              </Field>
            </div>
            <Field label="تفاصيل العنوان" hint="اسم الشارع، رقم المبنى، علامة مميزة قريبة"><input value={form.details} onChange={set('details')} required /></Field>
            {!addressId && (
              <label className="check-line"><input type="checkbox" checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)} /> حفظ هذا العنوان في حسابي</label>
            )}
          </div>

          <div className="card pad">
            <h3>2. طريقة الدفع</h3>
            <label className="radio-card">
              <input type="radio" name="pay" checked={form.payment_method === 'cod'} onChange={() => setForm({ ...form, payment_method: 'cod' })} />
              <div><strong>الدفع عند الاستلام</strong><div className="muted small">ادفع نقدًا للمندوب عند وصول الطلب</div></div>
            </label>
            <label className="radio-card disabled">
              <input type="radio" name="pay" disabled />
              <div><strong>الدفع الإلكتروني</strong><div className="muted small">قريبًا — يتطلب ربط بوابة دفع معتمدة</div></div>
            </label>
            <Field label="ملاحظات الطلب (اختياري)"><textarea rows={2} value={form.notes} onChange={set('notes')} placeholder="أي تعليمات خاصة للتاجر أو المندوب" /></Field>
          </div>
        </div>

        <aside className="card pad summary">
          <h3>ملخص المشتريات</h3>
          <div className="stack" style={{ marginBottom: 12 }}>
            {cart.items.map((it) => (
              <div key={it.id} className="sum-item">
                <span>{it.product_name} ×{it.qty} <span className="muted small">{it.variant_label || it.unit_label}</span></span>
                <span>{money(it.line_total)}</span>
              </div>
            ))}
          </div>
          <Field label="كود الخصم (اختياري)"><input value={form.coupon_code} onChange={set('coupon_code')} placeholder="مثال: JOZOUR10" /></Field>
          <div className="sum-row"><span>إجمالي المنتجات</span><span>{money(calc.subtotal)}</span></div>
          <div className="sum-row">
            <span>رسوم التوصيل ({cart.groups.length} متجر)</span>
            <span>{zone ? money(calc.fee) : '—'}</span>
          </div>
          {zone?.eta_hours ? <div className="muted small">موعد التوصيل المتوقع: خلال {zone.eta_hours} ساعة</div> : null}
          {calc.fee === 0 && !zone ? <div className="warn-text">اختر منطقة التوصيل لحساب الرسوم</div> : null}
          <div className="sum-row total"><span>الإجمالي</span><span>{money(calc.total)}</span></div>
          <button className="btn btn-primary block" disabled={saving || !zone} type="submit">{saving ? 'جاري تأكيد الطلب...' : 'تأكيد الطلب'}</button>
        </aside>
      </form>
    </div>
  );
}
