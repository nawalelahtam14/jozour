import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, dateAr, money } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Empty, Field, Loader, NavTabs, StatusChip, useToast } from '../ui.jsx';

/* ---------------- Orders ---------------- */
export function OrdersPage() {
  const [items, setItems] = useState(null);
  const [tab, setTab] = useState('all');
  useEffect(() => { api('/customer/orders').then((r) => setItems(r.items)).catch(() => setItems([])); }, []);
  if (!items) return <div className="container page"><Loader /></div>;
  const active = (o) => !['delivered', 'cancelled', 'rejected'].includes(o.status);
  const filtered = items.filter((o) => (tab === 'active' ? active(o) : tab === 'done' ? !active(o) : true));
  return (
    <div className="container page">
      <div className="page-head"><h1>طلباتي</h1></div>
      <NavTabs current={tab} onChange={setTab} tabs={[{ key: 'all', label: 'الكل' }, { key: 'active', label: 'الجارية' }, { key: 'done', label: 'المنتهية' }]} />
      {!filtered.length ? <Empty icon="📦" title="لا توجد طلبات" text="طلباتك ستظهر هنا بعد إتمام أي عملية شراء." action={<Link className="btn btn-primary" to="/">تسوق الآن</Link>} /> : (
        <div className="stack">
          {filtered.map((o) => (
            <Link to={`/orders/${o.id}`} className="card pad order-card" key={o.id}>
              <div className="row between wrap">
                <div><strong>طلب {o.code}</strong><div className="muted small">{dateAr(o.created_at)} • {o.item_count} منتج</div></div>
                <StatusChip status={o.status} />
              </div>
              <div className="row between" style={{ marginTop: 10 }}>
                <div className="muted small">{o.stores.map((s) => s.store_name).join(' • ')}</div>
                <strong>{money(o.total)}</strong>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrderDetailPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [reason, setReason] = useState('');
  const toast = useToast();
  const load = () => api(`/customer/orders/${id}`).then(setData).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, [id]);
  if (!data) return <div className="container page"><Loader /></div>;
  const { order, subOrders, timeline } = data;
  const canCancel = ['pending_merchant', 'pending'].includes(order.status) || subOrders.some((s) => s.status === 'pending_merchant');
  const cancel = async () => {
    if (!reason.trim()) return toast('اكتب سبب الإلغاء', 'error');
    try { await api(`/customer/orders/${order.id}/cancel`, { method: 'POST', body: { reason } }); toast('تم إلغاء الطلب'); setReason(''); load(); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className="container page">
      <div className="page-head">
        <div><h1>طلب {order.code}</h1><div className="muted small">{dateAr(order.created_at)}</div></div>
        <StatusChip status={order.status} />
      </div>
      <div className="checkout-layout">
        <div className="stack">
          {subOrders.map((so) => (
            <div className="card pad" key={so.id}>
              <div className="row between wrap">
                <Link to={`/stores/${so.store_id}`} className="store-line">
                  {so.store_logo ? <img src={so.store_logo} alt="" /> : null}<strong>{so.store_name}</strong>
                </Link>
                <StatusChip status={so.status} />
              </div>
              {so.rejection_reason && <div className="warn-text">سبب الرفض: {so.rejection_reason}</div>}
              {so.is_cold_chain && <div className="cold-chip">🧊 شحنة مبردة — توصيل سريع</div>}
              <div className="stack" style={{ marginTop: 10 }}>
                {so.items.map((it) => (
                  <div className="sum-item" key={it.id}>
                    <span>{it.product_name} ×{it.qty} <span className="muted small">{it.variant_label || it.options?.label || ''}</span></span>
                    <span>{money(it.line_total)}</span>
                  </div>
                ))}
              </div>
              <div className="sum-row"><span>رسوم التوصيل</span><span>{money(so.delivery_fee)}</span></div>
              {so.discount > 0 && <div className="sum-row ok-text"><span>الخصم</span><span>− {money(so.discount)}</span></div>}
              <div className="sum-row total"><span>إجمالي المتجر</span><span>{money(so.total)}</span></div>
              {so.agent_name && so.status === 'out_for_delivery' && <div className="muted small">المندوب: {so.agent_name} — {so.agent_phone || ''}</div>}
            </div>
          ))}
          {canCancel && (
            <div className="card pad">
              <h3>إلغاء الطلب</h3>
              <div className="row gap wrap">
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الإلغاء" />
                <button className="btn btn-danger" onClick={cancel}>تأكيد الإلغاء</button>
              </div>
            </div>
          )}
        </div>
        <aside className="stack">
          <div className="card pad">
            <h3>ملخص الطلب</h3>
            <div className="sum-row"><span>المجموع الفرعي</span><span>{money(order.subtotal)}</span></div>
            {order.discount > 0 && <div className="sum-row ok-text"><span>الخصم {order.coupon_code ? `(${order.coupon_code})` : ''}</span><span>− {money(order.discount)}</span></div>}
            <div className="sum-row"><span>رسوم التوصيل</span><span>{money(order.delivery_fee)}</span></div>
            <div className="sum-row total"><span>الإجمالي</span><span>{money(order.total)}</span></div>
            <div className="muted small">طريقة الدفع: {order.payment_method === 'cod' ? 'الدفع عند الاستلام' : 'دفع إلكتروني'}</div>
          </div>
          <div className="card pad">
            <h3>عنوان التوصيل</h3>
            <div>{order.customer_name} — {order.phone}</div>
            <div className="muted small">{order.governorate} / {order.city} / {order.area}</div>
            <div className="muted small">{order.details}</div>
          </div>
          <div className="card pad">
            <h3>مراحل الطلب</h3>
            <ol className="timeline">
              {timeline.map((t) => (
                <li key={t.key} className={t.at ? 'done' : ''}>
                  <span>{t.label}</span>
                  {t.at && <span className="muted small">{dateAr(t.at)}</span>}
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---------------- Profile ---------------- */
export function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('personal');
  const [form, setForm] = useState({ name: user?.name || '', phone: user?.phone || '', governorate: user?.governorate || '', city: user?.city || '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [addresses, setAddresses] = useState([]);
  const [addr, setAddr] = useState({ label: 'المنزل', governorate: '', city: '', area: '', details: '', phone: '' });
  const [zones, setZones] = useState([]);
  const [custom, setCustom] = useState([]);
  const [wholesale, setWholesale] = useState([]);
  const [ws, setWs] = useState({ business_name: '', contact_phone: '', needs: '' });

  const loadAddrs = () => api('/customer/addresses').then((r) => setAddresses(r.items));
  useEffect(() => {
    api('/delivery-zones', { auth: false }).then((r) => setZones(r.zones));
    if (user?.role === 'customer') {
      loadAddrs().catch(() => {});
      api('/customer/custom-requests').then((r) => setCustom(r.items)).catch(() => {});
      api('/customer/wholesale-requests').then((r) => setWholesale(r.items)).catch(() => {});
    }
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/auth/profile', { method: 'PATCH', body: form });
      setUser(r.user); toast('تم حفظ البيانات');
    } catch (err) { toast(err.message, 'error'); }
  };
  const changePw = async (e) => {
    e.preventDefault();
    try {
      await api('/auth/change-password', { method: 'POST', body: pw });
      setPw({ current_password: '', new_password: '' }); toast('تم تغيير كلمة المرور');
    } catch (err) { toast(err.message, 'error'); }
  };
  const addAddr = async (e) => {
    e.preventDefault();
    try {
      await api('/customer/addresses', { method: 'POST', body: { ...addr, is_default: addresses.length === 0 } });
      setAddr({ label: 'المنزل', governorate: '', city: '', area: '', details: '', phone: '' });
      loadAddrs(); toast('تم إضافة العنوان');
    } catch (err) { toast(err.message, 'error'); }
  };
  const delAddr = async (id) => {
    try { await api(`/customer/addresses/${id}`, { method: 'DELETE' }); loadAddrs(); } catch (err) { toast(err.message, 'error'); }
  };
  const setDefault = async (a) => {
    try { await api(`/customer/addresses/${a.id}`, { method: 'PUT', body: { ...a, is_default: true } }); loadAddrs(); } catch (err) { toast(err.message, 'error'); }
  };
  const respondCustom = async (id, action) => {
    try {
      await api(`/customer/custom-requests/${id}/respond`, { method: 'POST', body: { action } });
      setCustom((list) => list.map((c) => (c.id === id ? { ...c, status: action === 'accept' ? 'accepted' : action === 'decline' ? 'rejected' : 'cancelled' } : c)));
      toast('تم تحديث الطلب');
    } catch (err) { toast(err.message, 'error'); }
  };
  const sendWholesale = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/customer/wholesale-requests', { method: 'POST', body: ws });
      setWholesale([r.item, ...wholesale]); setWs({ business_name: '', contact_phone: '', needs: '' }); toast('تم إرسال طلب الجملة، سيتواصل معك فريق جذور');
    } catch (err) { toast(err.message, 'error'); }
  };

  const govs = [...new Set(zones.map((z) => z.governorate))];
  const cities = [...new Set(zones.filter((z) => z.governorate === addr.governorate).map((z) => z.city))];
  const areas = zones.filter((z) => z.governorate === addr.governorate && z.city === addr.city);

  const tabs = [
    { key: 'personal', label: 'البيانات الشخصية' },
    ...(user?.role === 'customer' ? [{ key: 'addresses', label: 'العناوين' }, { key: 'custom', label: 'طلبات التصميم' }, { key: 'wholesale', label: 'طلبات الجملة' }] : []),
    { key: 'security', label: 'كلمة المرور' },
  ];

  return (
    <div className="container page">
      <div className="page-head"><h1>حسابي</h1><button className="btn btn-ghost" onClick={() => { logout(); }}>تسجيل الخروج</button></div>
      <div className="profile-top card pad">
        <div className="avatar">{user?.name?.charAt(0) || '؟'}</div>
        <div><strong>{user?.name}</strong><div className="muted small">{user?.email || user?.phone}</div></div>
        <div className="row gap wrap" style={{ marginInlineStart: 'auto' }}>
          <Link className="btn btn-outline" to="/orders">طلباتي</Link>
          <Link className="btn btn-outline" to="/favorites">المفضلة</Link>
          <Link className="btn btn-outline" to="/support">الدعم</Link>
        </div>
      </div>
      <NavTabs current={tab} onChange={setTab} tabs={tabs} />
      {tab === 'personal' && (
        <form className="card pad" onSubmit={saveProfile}>
          <div className="grid-2">
            <Field label="الاسم الكامل"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
            <Field label="رقم الهاتف"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="المحافظة"><input value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} /></Field>
            <Field label="المدينة"><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
          </div>
          <button className="btn btn-primary">حفظ التعديلات</button>
        </form>
      )}
      {tab === 'security' && (
        <form className="card pad narrow" onSubmit={changePw}>
          <Field label="كلمة المرور الحالية"><input type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required /></Field>
          <Field label="كلمة المرور الجديدة"><input type="password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} minLength={6} required /></Field>
          <button className="btn btn-primary">تغيير كلمة المرور</button>
        </form>
      )}
      {tab === 'addresses' && (
        <div className="stack">
          <form className="card pad" onSubmit={addAddr}>
            <h3>إضافة عنوان جديد</h3>
            <div className="grid-3">
              <Field label="اسم العنوان"><input value={addr.label} onChange={(e) => setAddr({ ...addr, label: e.target.value })} /></Field>
              <Field label="المحافظة">
                <select value={addr.governorate} onChange={(e) => setAddr({ ...addr, governorate: e.target.value, city: '', area: '' })} required>
                  <option value="">اختر</option>{govs.map((g) => <option key={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="المدينة">
                <select value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value, area: '' })} required>
                  <option value="">اختر</option>{cities.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="المنطقة">
                <select value={addr.area} onChange={(e) => setAddr({ ...addr, area: e.target.value })} required>
                  <option value="">اختر</option>{areas.map((a) => <option key={a.id} value={a.area}>{a.area}</option>)}
                </select>
              </Field>
              <Field label="رقم الهاتف"><input value={addr.phone} onChange={(e) => setAddr({ ...addr, phone: e.target.value })} /></Field>
              <Field label="تفاصيل العنوان"><input value={addr.details} onChange={(e) => setAddr({ ...addr, details: e.target.value })} required /></Field>
            </div>
            <button className="btn btn-primary">إضافة العنوان</button>
          </form>
          <div className="grid-2">
            {addresses.map((a) => (
              <div className="card pad" key={a.id}>
                <div className="row between"><strong>{a.label}</strong>{a.is_default ? <span className="chip ok">افتراضي</span> : null}</div>
                <div className="muted small">{a.governorate} / {a.city} / {a.area}</div>
                <div className="muted small">{a.details} {a.phone ? `— ${a.phone}` : ''}</div>
                <div className="row gap" style={{ marginTop: 8 }}>
                  {!a.is_default && <button className="btn btn-outline btn-sm" onClick={() => setDefault(a)}>تعيين كافتراضي</button>}
                  <button className="btn btn-ghost btn-sm" onClick={() => delAddr(a.id)}>حذف</button>
                </div>
              </div>
            ))}
            {!addresses.length && <div className="muted">لا توجد عناوين محفوظة بعد.</div>}
          </div>
        </div>
      )}
      {tab === 'custom' && (
        <div className="stack">
          {!custom.length ? <Empty icon="🧵" title="لا توجد طلبات تصميم خاصة" text="افتح أي منتج تطريز واضغط على «طلب تصميم خاص»." /> : custom.map((c) => (
            <div className="card pad" key={c.id}>
              <div className="row between wrap">
                <div><strong>{c.product_name}</strong><div className="muted small">{c.store_name} • {dateAr(c.created_at)}</div></div>
                <StatusChip status={c.status} />
              </div>
              <div className="muted small">مقاس: {c.size || '—'} • لون: {c.color || '—'} • الكمية: {c.quantity}</div>
              {c.design_notes && <div className="muted small">التفاصيل: {c.design_notes}</div>}
              {c.status === 'offer_sent' && (
                <div className="offer-box">
                  <div>عرض التاجر: <strong>{money(c.offered_price)}</strong> — مدة التنفيذ: {c.offered_days} يوم{c.merchant_notes ? ` — ${c.merchant_notes}` : ''}</div>
                  <div className="row gap">
                    <button className="btn btn-primary btn-sm" onClick={() => respondCustom(c.id, 'accept')}>موافقة على العرض</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => respondCustom(c.id, 'decline')}>رفض</button>
                  </div>
                </div>
              )}
              {['requested', 'offer_sent'].includes(c.status) && (
                <button className="btn btn-ghost btn-sm" onClick={() => respondCustom(c.id, 'cancel')}>إلغاء الطلب</button>
              )}
            </div>
          ))}
        </div>
      )}
      {tab === 'wholesale' && (
        <div className="stack">
          <form className="card pad" onSubmit={sendWholesale}>
            <h3>طلب بيع بالجملة (مطاعم، فنادق، محلات)</h3>
            <div className="grid-2">
              <Field label="اسم النشاط"><input value={ws.business_name} onChange={(e) => setWs({ ...ws, business_name: e.target.value })} required /></Field>
              <Field label="رقم التواصل"><input value={ws.contact_phone} onChange={(e) => setWs({ ...ws, contact_phone: e.target.value })} required /></Field>
            </div>
            <Field label="الاحتياجات والكميات المطلوبة"><textarea rows={3} value={ws.needs} onChange={(e) => setWs({ ...ws, needs: e.target.value })} required /></Field>
            <button className="btn btn-primary">إرسال الطلب</button>
          </form>
          {wholesale.map((w) => (
            <div className="card pad" key={w.id}>
              <div className="row between"><strong>{w.business_name}</strong><StatusChip status={w.status} /></div>
              <div className="muted small">{w.needs}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Notifications ---------------- */
export function NotificationsPage() {
  const [data, setData] = useState(null);
  const toast = useToast();
  const load = () => api('/notifications').then(setData).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, []);
  if (!data) return <div className="container page"><Loader /></div>;
  const readAll = async () => { await api('/notifications/read-all', { method: 'POST' }); load(); };
  const readOne = async (n) => { if (!n.is_read) { await api(`/notifications/${n.id}/read`, { method: 'POST' }); load(); } };
  return (
    <div className="container page">
      <div className="page-head"><h1>الإشعارات</h1>{data.unread > 0 && <button className="btn btn-outline" onClick={readAll}>قراءة الكل</button>}</div>
      {!data.items.length ? <Empty icon="🔔" title="لا توجد إشعارات" text="ستصلك الإشعارات هنا عند تحديث حالة طلباتك أو وجود عروض جديدة." /> : (
        <div className="stack">
          {data.items.map((n) => (
            <div key={n.id} className={`card pad notif ${n.is_read ? '' : 'unread'}`} onClick={() => readOne(n)}>
              <div className="row between wrap"><strong>{n.title}</strong><span className="muted small">{dateAr(n.created_at)}</span></div>
              <div className="muted">{n.body}</div>
              {n.link && <Link className="link" to={n.link}>عرض التفاصيل</Link>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Support ---------------- */
export function SupportPage() {
  const [items, setItems] = useState([]);
  const [faq, setFaq] = useState([]);
  const [form, setForm] = useState({ subject: '', message: '' });
  const toast = useToast();
  const { user } = useAuth();
  useEffect(() => {
    api('/faq', { auth: false }).then((r) => setFaq(r.items)).catch(() => {});
    if (user) api('/customer/complaints').then((r) => setItems(r.items)).catch(() => {});
  }, [user]);
  const submit = async (e) => {
    e.preventDefault();
    if (!user) return toast('سجّل الدخول لإرسال شكوى أو استفسار', 'error');
    try {
      const r = await api('/customer/complaints', { method: 'POST', body: form });
      setItems([r.item, ...items]); setForm({ subject: '', message: '' }); toast('تم إرسال رسالتك، سيتواصل معك الدعم قريبًا');
    } catch (err) { toast(err.message, 'error'); }
  };
  return (
    <div className="container page">
      <div className="page-head"><h1>خدمة العملاء</h1></div>
      <div className="checkout-layout">
        <div className="stack">
          <div className="card pad">
            <h3>إرسال شكوى أو استفسار</h3>
            <form onSubmit={submit}>
              <Field label="الموضوع"><input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required /></Field>
              <Field label="التفاصيل"><textarea rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required /></Field>
              <button className="btn btn-primary">إرسال</button>
            </form>
          </div>
          {items.map((c) => (
            <div className="card pad" key={c.id}>
              <div className="row between"><strong>{c.subject}</strong><StatusChip status={c.status} /></div>
              <div className="muted small">{dateAr(c.created_at)}</div>
              <div>{c.message}</div>
              {c.reply && <div className="reply-box"><strong>رد الدعم:</strong> {c.reply}</div>}
            </div>
          ))}
        </div>
        <aside className="card pad">
          <h3>الأسئلة الشائعة</h3>
          <div className="stack">
            {faq.map((f, i) => (
              <details key={i} className="faq-item"><summary>{f.q}</summary><p className="muted">{f.a}</p></details>
            ))}
            {!faq.length && <div className="muted">لا توجد أسئلة شائعة حاليًا.</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}
