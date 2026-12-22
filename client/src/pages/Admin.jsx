import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, dateAr, dayAr, getToken, money, qs } from '../api.js';
import { Empty, Field, ImageUploader, Loader, Modal, NavTabs, StatusChip, useToast } from '../ui.jsx';
import { AutoStats, AutoTable } from './Merchant.jsx';

/* ================= Labels ================= */
const AL = {
  customers: 'إجمالي العملاء', merchants_total: 'إجمالي التجار', merchants_pending: 'تجار بانتظار الموافقة', merchants_approved: 'تجار موافق عليهم',
  active_stores: 'المتاجر النشطة', products_total: 'إجمالي المنتجات', products_approved: 'منتجات منشورة', products_pending: 'منتجات بانتظار المراجعة',
  orders_total: 'إجمالي الطلبات', orders_pending: 'طلبات جديدة', orders_in_progress: 'طلبات قيد التنفيذ', orders_completed: 'طلبات مكتملة',
  orders_cancelled: 'طلبات ملغاة', orders_today: 'طلبات اليوم', gross_sales: 'إجمالي قيمة الطلبات', delivered_sales: 'مبيعات الطلبات المكتملة',
  commissions_total: 'إجمالي العمولات', commissions: 'إجمالي العمولات', delivery_fees_total: 'رسوم التوصيل', delivery_fees: 'رسوم التوصيل المحصلة',
  agent_payouts: 'مستحقات مندوبي التوصيل', subscriptions_total: 'إيراد الاشتراكات', subscriptions: 'رسوم الاشتراكات',
  promotions_total: 'إيراد الإعلانات والتمييز', promotions: 'رسوم التمييز والإعلانات', platform_profit: 'صافي أرباح التطبيق', platform_revenue: 'صافي إيرادات التطبيق',
  withdrawals_pending: 'طلبات سحب معلقة', open_complaints: 'شكاوى مفتوحة', delivery_agents: 'مندوبو التوصيل النشطون',
  base: 'إجمالي وعاء العمولة', total: 'الإجمالي', amount: 'المبلغ', orders: 'عدد الطلبات', gross: 'إجمالي', delivered_orders: 'الطلبات المكتملة',
  delivered_sales: 'مبيعات الطلبات المكتملة', cancelled_orders: 'الطلبات الملغاة', merchants_dues: 'مستحقات التجار', discounts: 'الخصومات',
  category: 'القسم', c: 'العدد', sales: 'المبيعات', qty: 'الكمية', store: 'المتجر', code: 'الكود', value: 'القيمة',
};

/* ================= Small helpers ================= */
async function downloadReport(format, from, to) {
  const res = await fetch(`/api/admin/reports/export${qs({ format, from, to })}`, {
    headers: { authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error('تعذر تصدير التقرير');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (format === 'pdf') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  const a = document.createElement('a');
  a.href = url; a.download = `jozour-report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function Bars({ rows, labelKey, valueKey, title, moneyValue = true }) {
  if (!rows || !rows.length) return <p className="muted">لا توجد بيانات بعد</p>;
  const max = Math.max(...rows.map((r) => Number(r[valueKey]) || 0), 1);
  return (
    <div>
      {title ? <h4 style={{ margin: '0 0 8px' }}>{title}</h4> : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 180, overflowX: 'auto', paddingBottom: 4 }}>
        {rows.map((r, i) => {
          const v = Number(r[valueKey]) || 0;
          return (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 52, flex: 1 }} title={`${r[labelKey]}: ${v}`}>
              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{moneyValue ? v.toLocaleString('ar-EG') : v}</div>
              <div style={{ width: '100%', maxWidth: 40, height: Math.max(4, (v / max) * 120), background: 'linear-gradient(180deg,#477B42,#174D2A)', borderRadius: 8 }} />
              <div style={{ fontSize: 10, whiteSpace: 'nowrap', marginTop: 4 }}>{String(r[labelKey] || '').slice(5)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ================= Overview ================= */
function Overview({ onGo }) {
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [charts, setCharts] = useState(null);
  useEffect(() => {
    Promise.all([api('/admin/stats'), api('/admin/charts?days=14')]).then(([s, c]) => { setStats(s); setCharts(c); }).catch((e) => toast(e.message));
  }, []);
  if (!stats) return <Loader />;
  return (
    <div className="stack">
      <AutoStats data={stats} labels={AL} />
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>مبيعات آخر 14 يومًا</h3>
        <Bars rows={charts?.sales} labelKey="day" valueKey="total" />
      </div>
      <div className="grid-2">
        <div className="card pad">
          <h3 style={{ marginTop: 0 }}>المبيعات حسب القسم</h3>
          <AutoTable rows={charts?.by_category} cols={[{ key: 'category', label: 'القسم' }, { key: 'sales', label: 'المبيعات' }, { key: 'qty', label: 'الكمية' }]} empty="لا توجد مبيعات" />
        </div>
        <div className="card pad">
          <h3 style={{ marginTop: 0 }}>حالة الطلبات</h3>
          <AutoTable rows={charts?.order_status} cols={[{ key: 'status', label: 'الحالة' }, { key: 'c', label: 'العدد' }]} empty="لا توجد طلبات" />
        </div>
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>أفضل المتاجر</h3>
        <AutoTable rows={charts?.top_stores} cols={[{ key: 'store', label: 'المتجر' }, { key: 'sales', label: 'المبيعات' }, { key: 'orders', label: 'الطلبات' }]} empty="لا توجد بيانات" />
      </div>
      <div className="row-actions">
        <button className="btn" onClick={() => onGo('merchants')}>مراجعة التجار {stats.merchants_pending ? `(${stats.merchants_pending})` : ''}</button>
        <button className="btn ghost" onClick={() => onGo('products')}>مراجعة المنتجات {stats.products_pending ? `(${stats.products_pending})` : ''}</button>
        <button className="btn ghost" onClick={() => onGo('orders')}>إدارة الطلبات</button>
        <button className="btn ghost" onClick={() => onGo('reports')}>التقارير المالية</button>
      </div>
    </div>
  );
}

/* ================= Merchants ================= */
function AdminMerchants() {
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const [items, setItems] = useState(null);
  const load = useCallback(async () => {
    try { const d = await api(`/admin/merchants${status && status !== 'all' ? qs({ status }) : ''}`); setItems(d.items || []); }
    catch (e) { toast(e.message); }
  }, [status]);
  useEffect(() => { setItems(null); load(); }, [load]);
  const act = async (m, action, body) => {
    try { await api(`/admin/merchants/${m.id}`, { method: 'PUT', body: { action, ...(body || {}) } }); toast('تم تنفيذ الإجراء'); load(); }
    catch (e) { toast(e.message); }
  };
  const reject = (m) => { const reason = window.prompt('سبب رفض المتجر:', 'لم يستوفِ المتجر متطلبات الانضمام'); if (reason !== null) act(m, 'reject', { reason }); };
  const suspend = (m) => { const reason = window.prompt('سبب إيقاف المتجر:', 'مخالفة سياسات المنصة'); if (reason !== null) act(m, 'suspend', { reason }); };
  const commission = (m) => {
    const v = window.prompt('نسبة العمولة الخاصة لهذا التاجر (اتركها فارغة لاستخدام عمولة القسم):', m.commission_rate ?? '');
    if (v === null) return;
    act(m, 'commission', { commission_rate: v === '' ? null : Number(v) });
  };
  const filters = [{ key: 'pending', label: 'بانتظار المراجعة' }, { key: 'approved', label: 'معتمدون' }, { key: 'rejected', label: 'مرفوضون' }, { key: 'suspended', label: 'موقوفون' }, { key: 'all', label: 'الكل' }];
  return (
    <div>
      <NavTabs tabs={filters} current={status} onChange={setStatus} />
      {!items ? <Loader /> : !items.length ? <Empty icon="🏪" title="لا يوجد تجار في هذه الحالة" text="ستظهر طلبات انضمام التجار هنا لمراجعتها." /> : (
        <div className="stack">
          {items.map((m) => (
            <div className="card pad" key={m.id}>
              <div className="row-between">
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  {m.logo_url ? <img src={m.logo_url} alt="" style={{ width: 54, height: 54, borderRadius: 14, objectFit: 'cover' }} /> : <div style={{ width: 54, height: 54, borderRadius: 14, background: 'var(--beige)', display: 'grid', placeItems: 'center', fontSize: 24 }}>🏪</div>}
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 17 }}>{m.store_name}</div>
                    <div className="muted" style={{ fontSize: 13 }}>{m.owner_name} · {m.owner_email} · {m.owner_phone || m.contact_phone || ''}</div>
                  </div>
                </div>
                <StatusChip status={m.status} />
              </div>
              <div className="divider" />
              {m.description ? <p style={{ margin: '0 0 8px' }}>{m.description}</p> : null}
              <div className="muted" style={{ fontSize: 13, lineHeight: 1.9 }}>
                المحافظة: {m.governorate || '—'} · المدينة: {m.city || '—'} · العنوان: {m.address || '—'}<br />
                هاتف المتجر: {m.contact_phone || '—'} · عدد المنتجات: {m.products_count ?? 0} · تقييم المتجر: {m.rating_avg || '—'}
                {m.commission_rate != null ? ` · عمولة خاصة: ${m.commission_rate}%` : ' · عمولة القسم الافتراضية'}
                <br />تاريخ الطلب: {dateAr(m.created_at)}
                {m.activity_proof ? <><br />إثبات النشاط: {m.activity_proof}</> : null}
              </div>
              {m.rejection_reason ? <div className="alert err">سبب الرفض: {m.rejection_reason}</div> : null}
              <div className="row-actions" style={{ marginTop: 10 }}>
                {m.status === 'pending' && (
                  <>
                    <button className="btn" onClick={() => act(m, 'approve')}>قبول المتجر</button>
                    <button className="btn ghost danger" onClick={() => reject(m)}>رفض</button>
                  </>
                )}
                {m.status === 'rejected' && <button className="btn" onClick={() => act(m, 'approve')}>قبول وإعادة التفعيل</button>}
                {m.status === 'approved' && <button className="btn ghost danger" onClick={() => suspend(m)}>إيقاف المتجر</button>}
                {m.status === 'suspended' && <button className="btn" onClick={() => act(m, 'reactivate')}>إعادة التفعيل</button>}
                <button className="btn ghost" onClick={() => commission(m)}>تحديد عمولة خاصة</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= Products ================= */
function AdminProducts({ cats }) {
  const toast = useToast();
  const [status, setStatus] = useState('pending');
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => {
    try { const d = await api(`/admin/products${qs({ status: status === 'all' ? '' : status, q })}`); setItems(d.items || []); }
    catch (e) { toast(e.message); }
  }, [status, q]);
  useEffect(() => { setItems(null); load(); }, [load]);
  const act = async (p, action, body) => {
    try { await api(`/admin/products/${p.id}`, { method: 'PUT', body: { action, ...(body || {}) } }); toast('تم تنفيذ الإجراء'); load(); }
    catch (e) { toast(e.message); }
  };
  const reject = (p) => { const reason = window.prompt('سبب رفض المنتج:', 'لم يستوفِ المنتج متطلبات المحتوى'); if (reason !== null) act(p, 'reject', { reason }); };
  const disable = (p) => { const reason = window.prompt('سبب إيقاف المنتج:', 'إيقاف من الإدارة'); if (reason !== null) act(p, 'disable', { reason }); };
  const feature = (p) => {
    const days = window.prompt('مدة التمييز (أيام من 1 إلى 60):', '7');
    if (days !== null) act(p, 'feature', { days: Number(days) || 7 });
  };
  const saveEdit = async (e) => {
    e.preventDefault();
    const b = edit;
    try {
      await api(`/admin/products/${b.id}`, { method: 'PUT', body: { action: 'edit', name: b.name, price: Number(b.price), discount_price: b.discount_price === '' || b.discount_price == null ? null : Number(b.discount_price), stock: Number(b.stock), category_id: Number(b.category_id), is_cold_chain: !!b.is_cold_chain } });
      toast('تم حفظ التعديلات'); setEdit(null); load();
    } catch (err) { toast(err.message); }
  };
  const filters = [{ key: 'pending', label: 'بانتظار المراجعة' }, { key: 'approved', label: 'منشورة' }, { key: 'rejected', label: 'مرفوضة' }, { key: 'disabled', label: 'موقوفة' }, { key: 'all', label: 'الكل' }];
  return (
    <div>
      <NavTabs tabs={filters} current={status} onChange={setStatus} />
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="ابحث باسم المنتج أو المتجر…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn ghost" onClick={load}>بحث</button>
      </div>
      {!items ? <Loader /> : !items.length ? <Empty icon="📦" title="لا توجد منتجات" text="ستظهر منتجات التجار هنا للمراجعة قبل النشر." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>المنتج</th><th>المتجر / القسم</th><th>السعر</th><th>المخزون</th><th>الحالة</th><th>إجراءات</th></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      {p.image ? <img src={p.image} alt="" style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover' }} /> : <div style={{ width: 46, height: 46, borderRadius: 12, background: 'var(--beige)', display: 'grid', placeItems: 'center' }}>🖼️</div>}
                      <div>
                        <div style={{ fontWeight: 700 }}>{p.name}</div>
                        <div className="muted" style={{ fontSize: 12 }}>{p.is_featured ? '⭐ مميز' : ''} {p.unit_label || ''}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div>{p.store_name}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{p.category_name}{p.subcategory_name ? ` / ${p.subcategory_name}` : ''}</div>
                  </td>
                  <td>{p.discount_price ? <><b>{money(p.discount_price)}</b> <s className="muted">{money(p.price)}</s></> : money(p.price)}</td>
                  <td>{p.stock ?? 0}</td>
                  <td><StatusChip status={p.status} />{p.reject_reason ? <div className="muted" style={{ fontSize: 11 }}>{p.reject_reason}</div> : null}</td>
                  <td>
                    <div className="row-actions">
                      {p.status === 'pending' && (
                        <>
                          <button className="btn sm" onClick={() => act(p, 'approve')}>موافقة ونشر</button>
                          <button className="btn ghost sm danger" onClick={() => reject(p)}>رفض</button>
                        </>
                      )}
                      {p.status === 'approved' && <button className="btn ghost sm danger" onClick={() => disable(p)}>إيقاف</button>}
                      {p.status === 'disabled' && <button className="btn sm" onClick={() => act(p, 'enable')}>إعادة النشر</button>}
                      {p.status === 'rejected' && <button className="btn sm" onClick={() => act(p, 'approve')}>موافقة</button>}
                      <button className="btn ghost sm" onClick={() => setEdit({ ...p, discount_price: p.discount_price ?? '' })}>تعديل</button>
                      {p.is_featured
                        ? <button className="btn ghost sm" onClick={() => act(p, 'unfeature')}>إلغاء التمييز</button>
                        : <button className="btn ghost sm" onClick={() => feature(p)}>تمييز</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit ? (
        <Modal title={`تعديل المنتج: ${edit.name}`} onClose={() => setEdit(null)}>
          <form onSubmit={saveEdit}>
            <Field label="اسم المنتج"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="row-2">
              <Field label="السعر"><input className="input" type="number" step="0.01" min="0" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></Field>
              <Field label="سعر الخصم"><input className="input" type="number" step="0.01" min="0" value={edit.discount_price} onChange={(e) => setEdit({ ...edit, discount_price: e.target.value })} /></Field>
            </div>
            <div className="row-2">
              <Field label="المخزون"><input className="input" type="number" min="0" value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: e.target.value })} /></Field>
              <Field label="القسم">
                <select className="input" value={edit.category_id} onChange={(e) => setEdit({ ...edit, category_id: e.target.value })}>
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            </div>
            <label className="check"><input type="checkbox" checked={!!edit.is_cold_chain} onChange={(e) => setEdit({ ...edit, is_cold_chain: e.target.checked })} /> يتطلب سلسلة تبريد</label>
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button className="btn">حفظ التعديلات</button>
              <button type="button" className="btn ghost" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/* ================= Orders ================= */
function OrderDetail({ orderId, onClose }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [agents, setAgents] = useState([]);
  const [assign, setAssign] = useState({});
  const load = useCallback(async () => { try { setD(await api(`/admin/orders/${orderId}`)); } catch (e) { toast(e.message); } }, [orderId]);
  useEffect(() => {
    load();
    api('/admin/agents').then((r) => setAgents((r.items || []).filter((a) => a.is_active))).catch(() => {});
  }, [load]);
  if (!d) return <Modal title={`تفاصيل الطلب #${orderId}`} onClose={onClose}><Loader /></Modal>;
  const o = d.order;
  const doAssign = async (so) => {
    const agentId = Number(assign[so.id]);
    if (!agentId) return toast('اختر مندوب التوصيل أولًا');
    try { await api(`/admin/sub-orders/${so.id}/assign`, { method: 'PUT', body: { agent_id: agentId } }); toast('تم إسناد الطلب للمندوب'); load(); }
    catch (e) { toast(e.message); }
  };
  const setStatus = async (so, status) => {
    try { await api(`/admin/sub-orders/${so.id}/status`, { method: 'PUT', body: { status, reason: status === 'cancelled' ? 'إلغاء من الإدارة' : undefined } }); toast('تم تحديث حالة الطلب الفرعي'); load(); }
    catch (e) { toast(e.message); }
  };
  const cancelOrder = async () => {
    const reason = window.prompt('سبب إلغاء الطلب:', 'مراجعة إدارية');
    if (reason === null) return;
    try { await api(`/admin/orders/${orderId}/cancel`, { method: 'POST', body: { reason } }); toast('تم إلغاء الطلب'); load(); }
    catch (e) { toast(e.message); }
  };
  return (
    <Modal title={`تفاصيل الطلب ${o.code} (#${o.id})`} onClose={onClose}>
      <div className="row-between">
        <div className="muted" style={{ fontSize: 13 }}>{dateAr(o.created_at)} · {o.customer_email}</div>
        <StatusChip status={o.status} />
      </div>
      <div className="divider" />
      <div className="muted" style={{ fontSize: 14, lineHeight: 1.9 }}>
        <b>{o.customer_name || o.shipping_name || 'العميل'}</b> · {o.customer_phone || o.shipping_phone || o.phone || ''}<br />
        {[o.governorate || o.shipping_governorate, o.city || o.shipping_city, o.area || o.shipping_area, o.details || o.shipping_details || o.address_text].filter(Boolean).join(' - ')}
        {o.notes ? <><br />ملاحظات العميل: {o.notes}</> : null}
      </div>
      <div className="divider" />
      <div className="row-between" style={{ fontSize: 14 }}>
        <span>المنتجات: <b>{money(o.subtotal ?? o.items_total ?? 0)}</b></span>
        <span>التوصيل: <b>{money(o.delivery_fee || 0)}</b></span>
        <span>الخصم: <b>{money(o.discount || 0)}</b></span>
        <span>الإجمالي: <b>{money(o.total)}</b></span>
      </div>
      <div className="divider" />
      <h4 style={{ margin: '0 0 8px' }}>الطلبات الفرعية حسب التاجر</h4>
      <div className="stack">
        {(d.subOrders || []).map((so) => (
          <div className="card pad" key={so.id} style={{ background: '#fff' }}>
            <div className="row-between">
              <div>
                <b>{so.store_name}</b> <span className="muted" style={{ fontSize: 12 }}>#{so.id}</span>
                <div className="muted" style={{ fontSize: 12 }}>المنطقة: {so.zone_area || '—'} · المندوب: {so.agent_name || 'غير مُسند'}</div>
              </div>
              <StatusChip status={so.status} />
            </div>
            <div style={{ margin: '8px 0', fontSize: 14 }}>
              {(so.items || []).map((it, i) => (
                <div key={i} className="row-between">
                  <span>{it.product_name} {it.variant_label ? `(${it.variant_label})` : ''} × {it.qty}</span>
                  <span>{money(it.line_total)}</span>
                </div>
              ))}
            </div>
            <div className="muted" style={{ fontSize: 13 }}>
              إجمالي: {money(so.total)} · عمولة التطبيق: {money(so.commission_amount)} · صافي التاجر: {money(so.merchant_net)} · التوصيل: {money(so.delivery_fee)}
            </div>
            {!['delivered', 'cancelled', 'rejected'].includes(so.status) ? (
              <div className="row-actions" style={{ marginTop: 10 }}>
                {['pending_merchant', 'accepted', 'preparing', 'ready'].includes(so.status) && (
                  <>
                    <select className="input" style={{ maxWidth: 200 }} value={assign[so.id] || ''} onChange={(e) => setAssign({ ...assign, [so.id]: e.target.value })}>
                      <option value="">— اختر مندوب —</option>
                      {agents.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.governorate || a.vehicle || 'مندوب'})</option>)}
                    </select>
                    <button className="btn sm" onClick={() => doAssign(so)}>إسناد المندوب</button>
                  </>
                )}
                {so.status === 'pending_merchant' && <button className="btn ghost sm" onClick={() => setStatus(so, 'accepted')}>قبول</button>}
                {so.status === 'accepted' && <button className="btn ghost sm" onClick={() => setStatus(so, 'preparing')}>قيد التجهيز</button>}
                {so.status === 'preparing' && <button className="btn ghost sm" onClick={() => setStatus(so, 'ready')}>جاهز للاستلام</button>}
                {so.status === 'ready' && <button className="btn ghost sm" onClick={() => setStatus(so, 'out_for_delivery')}>خرج للتوصيل</button>}
                {so.status === 'out_for_delivery' && <button className="btn ghost sm" onClick={() => setStatus(so, 'delivered')}>تأكيد التسليم</button>}
                <button className="btn ghost sm danger" onClick={() => setStatus(so, 'cancelled')}>إلغاء الفرعي</button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {(d.payments || []).length ? <><div className="divider" /><h4 style={{ margin: '0 0 8px' }}>المدفوعات</h4><AutoTable rows={d.payments} cols={[{ key: 'method', label: 'الطريقة' }, { key: 'status', label: 'الحالة' }, { key: 'amount', label: 'المبلغ' }, { key: 'created_at', label: 'التاريخ' }]} /></> : null}
      <div className="row-actions" style={{ marginTop: 14 }}>
        {!['delivered', 'cancelled'].includes(o.status) && <button className="btn danger" onClick={cancelOrder}>إلغاء الطلب بالكامل</button>}
        <button className="btn ghost" onClick={onClose}>إغلاق</button>
      </div>
    </Modal>
  );
}

function AdminOrders() {
  const toast = useToast();
  const [status, setStatus] = useState('all');
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    try { const d = await api(`/admin/orders${status !== 'all' ? qs({ status }) : ''}`); setItems(d.items || []); }
    catch (e) { toast(e.message); }
  }, [status]);
  useEffect(() => { setItems(null); load(); }, [load]);
  const filters = [{ key: 'all', label: 'الكل' }, { key: 'pending_merchant', label: 'جديد' }, { key: 'accepted', label: 'مقبول' }, { key: 'preparing', label: 'قيد التجهيز' }, { key: 'ready', label: 'جاهز' }, { key: 'out_for_delivery', label: 'خرج للتوصيل' }, { key: 'delivered', label: 'مسلّم' }, { key: 'cancelled', label: 'ملغي' }];
  return (
    <div>
      <NavTabs tabs={filters} current={status} onChange={setStatus} />
      {!items ? <Loader /> : !items.length ? <Empty icon="🧾" title="لا توجد طلبات" text="طلبات العملاء ستظهر هنا لمتابعتها والتحكم في حالاتها." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>الكود</th><th>العميل</th><th>الوجهة</th><th>الإجمالي</th><th>الفروع</th><th>الحالة</th><th></th></tr></thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id}>
                  <td><b>{o.code}</b><div className="muted" style={{ fontSize: 12 }}>{dayAr(o.created_at)}</div></td>
                  <td>{o.customer_name || o.shipping_name || '—'}<div className="muted" style={{ fontSize: 12 }}>{o.customer_phone || o.shipping_phone || ''}</div></td>
                  <td>{[o.governorate || o.shipping_governorate, o.city || o.shipping_city].filter(Boolean).join(' - ') || '—'}</td>
                  <td>{money(o.total)}</td>
                  <td>{o.sub_orders_count ?? '—'}</td>
                  <td><StatusChip status={o.status} /></td>
                  <td><button className="btn ghost sm" onClick={() => setOpen(o.id)}>تفاصيل</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open ? <OrderDetail orderId={open} onClose={() => { setOpen(null); load(); }} /> : null}
    </div>
  );
}

/* ================= Categories ================= */
function AdminCategories({ onChanged }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/categories'); setItems(d.items || []); onChanged?.(); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault();
    const body = { name: edit.name, tagline: edit.tagline || '', image_url: edit.image_url || '', commission_rate: Number(edit.commission_rate) || 0, sort_order: Number(edit.sort_order) || 0, is_active: !!edit.is_active };
    try {
      if (edit.id) await api(`/admin/categories/${edit.id}`, { method: 'PUT', body });
      else await api('/admin/categories', { method: 'POST', body });
      toast('تم حفظ القسم'); setEdit(null); load();
    } catch (err) { toast(err.message); }
  };
  const del = async (c) => {
    if (!window.confirm(`حذف القسم «${c.name}»؟`)) return;
    try { const r = await api(`/admin/categories/${c.id}`, { method: 'DELETE' }); toast(r.message || 'تم الحذف'); load(); } catch (e) { toast(e.message); }
  };
  const addSub = async (c) => {
    const name = window.prompt(`اسم التصنيف الفرعي داخل «${c.name}»:`);
    if (!name) return;
    try { await api(`/admin/categories/${c.id}/subcategories`, { method: 'POST', body: { name } }); toast('تمت إضافة التصنيف'); load(); }
    catch (e) { toast(e.message); }
  };
  const delSub = async (s) => {
    if (!window.confirm(`حذف التصنيف «${s.name}»؟`)) return;
    try { await api(`/admin/subcategories/${s.id}`, { method: 'DELETE' }); toast('تم الحذف'); load(); } catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setEdit({ name: '', tagline: '', image_url: '', commission_rate: 10, sort_order: 0, is_active: true })}>+ إضافة قسم رئيسي</button>
      </div>
      <div className="stack">
        {items.map((c) => (
          <div className="card pad" key={c.id}>
            <div className="row-between">
              <div>
                <div style={{ fontWeight: 800, fontSize: 17 }}>{c.name} {!c.is_active ? <span className="muted">(موقوف)</span> : null}</div>
                <div className="muted" style={{ fontSize: 13 }}>{c.tagline || ''} · عمولة القسم: <b>{c.commission_rate}%</b> · منتجات منشورة: {c.products_count ?? 0}</div>
              </div>
              <div className="row-actions">
                <button className="btn ghost sm" onClick={() => setEdit({ ...c })}>تعديل</button>
                <button className="btn ghost sm danger" onClick={() => del(c)}>حذف</button>
              </div>
            </div>
            <div className="divider" />
            <div className="row-actions" style={{ alignItems: 'center' }}>
              {(c.subcategories || []).map((s) => (
                <span className="chip" key={s.id} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                  {s.name}
                  <button type="button" className="btn ghost sm" style={{ padding: '0 6px' }} onClick={() => delSub(s)} title="حذف">×</button>
                </span>
              ))}
              <button className="btn ghost sm" onClick={() => addSub(c)}>+ تصنيف فرعي</button>
            </div>
          </div>
        ))}
      </div>
      {edit ? (
        <Modal title={edit.id ? 'تعديل القسم' : 'إضافة قسم رئيسي'} onClose={() => setEdit(null)}>
          <form onSubmit={save}>
            <Field label="اسم القسم"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="الوصف المختصر"><input className="input" value={edit.tagline || ''} onChange={(e) => setEdit({ ...edit, tagline: e.target.value })} /></Field>
            <Field label="صورة القسم (اختياري)"><ImageUploader multiple={false} value={edit.image_url ? [edit.image_url] : []} onChange={(v) => setEdit({ ...edit, image_url: v[0] || '' })} /></Field>
            <div className="row-3">
              <Field label="نسبة العمولة %"><input className="input" type="number" min="0" max="60" step="0.5" value={edit.commission_rate} onChange={(e) => setEdit({ ...edit, commission_rate: e.target.value })} /></Field>
              <Field label="الترتيب"><input className="input" type="number" value={edit.sort_order} onChange={(e) => setEdit({ ...edit, sort_order: e.target.value })} /></Field>
              <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={!!edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> نشط</label>
            </div>
            <div className="row-actions">
              <button className="btn">حفظ</button>
              <button type="button" className="btn ghost" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/* ================= Coupons ================= */
function AdminCoupons() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/coupons'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault();
    const body = {
      code: edit.code, type: edit.type, value: Number(edit.value), min_order: Number(edit.min_order) || 0,
      max_discount: edit.max_discount === '' ? null : Number(edit.max_discount), usage_limit: edit.usage_limit === '' ? null : Number(edit.usage_limit),
      starts_at: edit.starts_at || null, ends_at: edit.ends_at || null, is_active: !!edit.is_active,
    };
    try {
      if (edit.id) await api(`/admin/coupons/${edit.id}`, { method: 'PUT', body });
      else await api('/admin/coupons', { method: 'POST', body });
      toast('تم حفظ الكوبون'); setEdit(null); load();
    } catch (err) { toast(err.message); }
  };
  const del = async (c) => {
    if (!window.confirm(`حذف الكوبون ${c.code}؟`)) return;
    try { const r = await api(`/admin/coupons/${c.id}`, { method: 'DELETE' }); toast(r.message || 'تم الحذف'); load(); } catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setEdit({ code: '', type: 'percent', value: 10, min_order: 100, max_discount: '', usage_limit: '', starts_at: '', ends_at: '', is_active: true })}>+ إنشاء كوبون</button>
      </div>
      {!items.length ? <Empty icon="🎟️" title="لا توجد كوبونات" text="أنشئ أكواد خصم للعملاء." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>الكود</th><th>النوع</th><th>القيمة</th><th>الحد الأدنى</th><th>الاستخدام</th><th>ينتهي</th><th>الحالة</th><th></th></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.code}</b></td>
                  <td>{c.type === 'percent' ? 'نسبة %' : 'مبلغ ثابت'}</td>
                  <td>{c.type === 'percent' ? `${c.value}%` : money(c.value)}</td>
                  <td>{money(c.min_order)}</td>
                  <td>{c.used_count ?? 0} / {c.usage_limit ?? '∞'}</td>
                  <td>{c.ends_at ? dayAr(c.ends_at) : '—'}</td>
                  <td><StatusChip status={c.is_active ? 'active' : 'disabled'} /></td>
                  <td>
                    <div className="row-actions">
                      <button className="btn ghost sm" onClick={() => setEdit({ ...c, max_discount: c.max_discount ?? '', usage_limit: c.usage_limit ?? '', starts_at: (c.starts_at || '').slice(0, 10), ends_at: (c.ends_at || '').slice(0, 10) })}>تعديل</button>
                      <button className="btn ghost sm danger" onClick={() => del(c)}>حذف</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit ? (
        <Modal title={edit.id ? 'تعديل الكوبون' : 'إنشاء كوبون جديد'} onClose={() => setEdit(null)}>
          <form onSubmit={save}>
            <div className="row-2">
              <Field label="كود الخصم"><input className="input" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} disabled={!!edit.id} /></Field>
              <Field label="نوع الخصم">
                <select className="input" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
                  <option value="percent">نسبة مئوية %</option>
                  <option value="fixed">مبلغ ثابت (ج.م)</option>
                </select>
              </Field>
            </div>
            <div className="row-3">
              <Field label="قيمة الخصم"><input className="input" type="number" min="0" step="0.01" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} /></Field>
              <Field label="الحد الأدنى للطلب"><input className="input" type="number" min="0" value={edit.min_order} onChange={(e) => setEdit({ ...edit, min_order: e.target.value })} /></Field>
              <Field label="أقصى خصم (للنسبة)"><input className="input" type="number" min="0" value={edit.max_discount} onChange={(e) => setEdit({ ...edit, max_discount: e.target.value })} /></Field>
            </div>
            <div className="row-3">
              <Field label="عدد مرات الاستخدام"><input className="input" type="number" min="1" value={edit.usage_limit} onChange={(e) => setEdit({ ...edit, usage_limit: e.target.value })} /></Field>
              <Field label="تاريخ البداية"><input className="input" type="date" value={(edit.starts_at || '').slice(0, 10)} onChange={(e) => setEdit({ ...edit, starts_at: e.target.value })} /></Field>
              <Field label="تاريخ النهاية"><input className="input" type="date" value={(edit.ends_at || '').slice(0, 10)} onChange={(e) => setEdit({ ...edit, ends_at: e.target.value })} /></Field>
            </div>
            <label className="check"><input type="checkbox" checked={!!edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> نشط</label>
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button className="btn">حفظ</button>
              <button type="button" className="btn ghost" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/* ================= Banners ================= */
function AdminBanners() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/banners'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault();
    const body = {
      title: edit.title, subtitle: edit.subtitle || '', image_url: edit.image_url || '', link: edit.link || '', position: Number(edit.position) || 0,
      starts_at: edit.starts_at || null, ends_at: edit.ends_at || null, is_active: !!edit.is_active,
    };
    try {
      if (edit.id) await api(`/admin/banners/${edit.id}`, { method: 'PUT', body });
      else await api('/admin/banners', { method: 'POST', body });
      toast('تم حفظ الإعلان'); setEdit(null); load();
    } catch (err) { toast(err.message); }
  };
  const del = async (b) => {
    if (!window.confirm('حذف الإعلان؟')) return;
    try { await api(`/admin/banners/${b.id}`, { method: 'DELETE' }); toast('تم الحذف'); load(); } catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setEdit({ title: '', subtitle: '', image_url: '', link: '', position: 0, starts_at: '', ends_at: '', is_active: true })}>+ إضافة إعلان رئيسية</button>
      </div>
      {!items.length ? <Empty icon="📣" title="لا توجد إعلانات" text="أضف بانرات تظهر في الصفحة الرئيسية." /> : (
        <div className="stack">
          {items.map((b) => (
            <div className="card pad" key={b.id}>
              <div className="row-between">
                <div>
                  <div style={{ fontWeight: 800 }}>{b.title}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{b.subtitle || ''}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    الترتيب: {b.position} · {b.starts_at ? dayAr(b.starts_at) : 'الآن'} → {b.ends_at ? dayAr(b.ends_at) : 'بدون نهاية'} {b.link ? `· الرابط: ${b.link}` : ''}
                  </div>
                </div>
                <div className="row-actions">
                  <StatusChip status={b.is_active ? 'active' : 'disabled'} />
                  <button className="btn ghost sm" onClick={() => setEdit({ ...b, starts_at: (b.starts_at || '').slice(0, 10), ends_at: (b.ends_at || '').slice(0, 10) })}>تعديل</button>
                  <button className="btn ghost sm danger" onClick={() => del(b)}>حذف</button>
                </div>
              </div>
              {b.image_url ? <img src={b.image_url} alt="" style={{ width: '100%', maxHeight: 140, objectFit: 'cover', borderRadius: 14, marginTop: 10 }} /> : null}
            </div>
          ))}
        </div>
      )}
      {edit ? (
        <Modal title={edit.id ? 'تعديل الإعلان' : 'إضافة إعلان'} onClose={() => setEdit(null)}>
          <form onSubmit={save}>
            <Field label="العنوان"><input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
            <Field label="العنوان الفرعي"><input className="input" value={edit.subtitle || ''} onChange={(e) => setEdit({ ...edit, subtitle: e.target.value })} /></Field>
            <Field label="صورة الإعلان"><ImageUploader multiple={false} value={edit.image_url ? [edit.image_url] : []} onChange={(v) => setEdit({ ...edit, image_url: v[0] || '' })} /></Field>
            <div className="row-3">
              <Field label="الرابط عند الضغط"><input className="input" value={edit.link || ''} onChange={(e) => setEdit({ ...edit, link: e.target.value })} placeholder="/category/herbs" /></Field>
              <Field label="الترتيب"><input className="input" type="number" value={edit.position} onChange={(e) => setEdit({ ...edit, position: e.target.value })} /></Field>
              <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={!!edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> نشط</label>
            </div>
            <div className="row-2">
              <Field label="تاريخ البداية"><input className="input" type="date" value={(edit.starts_at || '').slice(0, 10)} onChange={(e) => setEdit({ ...edit, starts_at: e.target.value })} /></Field>
              <Field label="تاريخ النهاية"><input className="input" type="date" value={(edit.ends_at || '').slice(0, 10)} onChange={(e) => setEdit({ ...edit, ends_at: e.target.value })} /></Field>
            </div>
            <div className="row-actions">
              <button className="btn">حفظ</button>
              <button type="button" className="btn ghost" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/* ================= Zones ================= */
function AdminZones() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/zones'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault();
    const body = { governorate: edit.governorate, city: edit.city, area: edit.area, fee: Number(edit.fee) || 0, eta_hours: Number(edit.eta_hours) || 24, supports_cold_chain: !!edit.supports_cold_chain, is_active: !!edit.is_active };
    try {
      if (edit.id) await api(`/admin/zones/${edit.id}`, { method: 'PUT', body });
      else await api('/admin/zones', { method: 'POST', body });
      toast('تم حفظ المنطقة'); setEdit(null); load();
    } catch (err) { toast(err.message); }
  };
  const del = async (z) => {
    if (!window.confirm(`حذف منطقة «${z.area}»؟`)) return;
    try { const r = await api(`/admin/zones/${z.id}`, { method: 'DELETE' }); toast(r.message || 'تم الحذف'); load(); } catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setEdit({ governorate: 'شمال سيناء', city: 'العريش', area: '', fee: 30, eta_hours: 24, supports_cold_chain: true, is_active: true })}>+ إضافة منطقة توصيل</button>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>المحافظة</th><th>المدينة</th><th>المنطقة</th><th>رسوم التوصيل</th><th>المدة (ساعة)</th><th>تبريد</th><th>الحالة</th><th></th></tr></thead>
          <tbody>
            {items.map((z) => (
              <tr key={z.id}>
                <td>{z.governorate}</td><td>{z.city}</td><td>{z.area}</td><td>{money(z.fee)}</td><td>{z.eta_hours}</td><td>{z.supports_cold_chain ? '✅' : '—'}</td>
                <td><StatusChip status={z.is_active ? 'active' : 'disabled'} /></td>
                <td>
                  <div className="row-actions">
                    <button className="btn ghost sm" onClick={() => setEdit({ ...z })}>تعديل</button>
                    <button className="btn ghost sm danger" onClick={() => del(z)}>حذف</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit ? (
        <Modal title={edit.id ? 'تعديل منطقة التوصيل' : 'إضافة منطقة توصيل'} onClose={() => setEdit(null)}>
          <form onSubmit={save}>
            <div className="row-3">
              <Field label="المحافظة"><input className="input" value={edit.governorate} onChange={(e) => setEdit({ ...edit, governorate: e.target.value })} /></Field>
              <Field label="المدينة"><input className="input" value={edit.city} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></Field>
              <Field label="المنطقة / الحي"><input className="input" value={edit.area} onChange={(e) => setEdit({ ...edit, area: e.target.value })} /></Field>
            </div>
            <div className="row-3">
              <Field label="رسوم التوصيل (ج.م)"><input className="input" type="number" min="0" step="0.5" value={edit.fee} onChange={(e) => setEdit({ ...edit, fee: e.target.value })} /></Field>
              <Field label="مدة التوصيل المتوقعة (ساعة)"><input className="input" type="number" min="1" value={edit.eta_hours} onChange={(e) => setEdit({ ...edit, eta_hours: e.target.value })} /></Field>
              <div style={{ alignSelf: 'end' }}>
                <label className="check"><input type="checkbox" checked={!!edit.supports_cold_chain} onChange={(e) => setEdit({ ...edit, supports_cold_chain: e.target.checked })} /> تدعم سلسلة التبريد</label>
                <label className="check"><input type="checkbox" checked={!!edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> نشطة</label>
              </div>
            </div>
            <div className="row-actions">
              <button className="btn">حفظ</button>
              <button type="button" className="btn ghost" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/* ================= Agents ================= */
function AdminAgents() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [creating, setCreating] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/agents'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const create = async (e) => {
    e.preventDefault();
    try {
      await api('/admin/agents', { method: 'POST', body: creating });
      toast('تم إنشاء حساب المندوب'); setCreating(null); load();
    } catch (err) { toast(err.message); }
  };
  const toggle = async (a) => {
    try { await api(`/admin/agents/${a.id}`, { method: 'PUT', body: { is_active: !a.is_active } }); toast('تم التحديث'); load(); }
    catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={() => setCreating({ name: '', email: '', phone: '', password: '', vehicle: '', governorate: '' })}>+ إضافة مندوب توصيل</button>
      </div>
      {!items.length ? <Empty icon="🛵" title="لا يوجد مندوبون" text="أضف حسابات مندوبي التوصيل ليتم إسناد الطلبات إليهم." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>الاسم</th><th>البريد / الهاتف</th><th>المركبة</th><th>المحافظة</th><th>التوصيلات المكتملة</th><th>الحالة</th><th></th></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.name}</b></td>
                  <td>{a.email}<div className="muted" style={{ fontSize: 12 }}>{a.phone || ''}</div></td>
                  <td>{a.vehicle || '—'}</td>
                  <td>{a.governorate || '—'}</td>
                  <td>{a.deliveries_count ?? 0}</td>
                  <td><StatusChip status={a.is_active ? 'active' : 'disabled'} /></td>
                  <td><button className="btn ghost sm" onClick={() => toggle(a)}>{a.is_active ? 'إيقاف' : 'تفعيل'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating ? (
        <Modal title="إضافة مندوب توصيل" onClose={() => setCreating(null)}>
          <form onSubmit={create}>
            <div className="row-2">
              <Field label="الاسم الكامل"><input className="input" value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} required /></Field>
              <Field label="البريد الإلكتروني"><input className="input" type="email" value={creating.email} onChange={(e) => setCreating({ ...creating, email: e.target.value })} required /></Field>
            </div>
            <div className="row-2">
              <Field label="رقم الهاتف"><input className="input" value={creating.phone} onChange={(e) => setCreating({ ...creating, phone: e.target.value })} /></Field>
              <Field label="كلمة المرور"><input className="input" type="password" value={creating.password} onChange={(e) => setCreating({ ...creating, password: e.target.value })} required /></Field>
            </div>
            <div className="row-2">
              <Field label="نوع المركبة"><input className="input" value={creating.vehicle} onChange={(e) => setCreating({ ...creating, vehicle: e.target.value })} placeholder="موتوسيكل / سيارة مبردة" /></Field>
              <Field label="المحافظة"><input className="input" value={creating.governorate} onChange={(e) => setCreating({ ...creating, governorate: e.target.value })} /></Field>
            </div>
            <div className="row-actions">
              <button className="btn">إنشاء الحساب</button>
              <button type="button" className="btn ghost" onClick={() => setCreating(null)}>إلغاء</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

/* ================= Customers ================= */
function AdminCustomers() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { const d = await api(`/admin/customers${qs({ q })}`); setItems(d.items || []); } catch (e) { toast(e.message); } }, [q]);
  useEffect(() => { setItems(null); load(); }, [load]);
  const toggle = async (c) => {
    try { await api(`/admin/users/${c.id}/status`, { method: 'PUT', body: { is_active: !c.is_active } }); toast('تم التحديث'); load(); }
    catch (e) { toast(e.message); }
  };
  return (
    <div>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="بحث بالاسم أو البريد أو الهاتف…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!items ? <Loader /> : !items.length ? <Empty icon="👥" title="لا يوجد عملاء" text="العملاء المسجلون سيظهرون هنا." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>الاسم</th><th>البريد / الهاتف</th><th>المحافظة</th><th>الطلبات</th><th>إجمالي الإنفاق</th><th>الحالة</th><th></th></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.name}</b><div className="muted" style={{ fontSize: 12 }}>{dayAr(c.created_at)}</div></td>
                  <td>{c.email}<div className="muted" style={{ fontSize: 12 }}>{c.phone || ''}</div></td>
                  <td>{[c.governorate, c.city].filter(Boolean).join(' - ') || '—'}</td>
                  <td>{c.orders_count ?? 0}</td>
                  <td>{money(c.total_spent)}</td>
                  <td><StatusChip status={c.is_active ? 'active' : 'disabled'} /></td>
                  <td><button className="btn ghost sm" onClick={() => toggle(c)}>{c.is_active ? 'تعطيل' : 'تفعيل'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ================= Commissions ================= */
function AdminCommissions() {
  const toast = useToast();
  const [d, setD] = useState(null);
  useEffect(() => { api('/admin/commissions').then(setD).catch((e) => toast(e.message)); }, []);
  if (!d) return <Loader />;
  return (
    <div className="stack">
      <AutoStats data={d.totals} labels={AL} />
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>العمولات حسب القسم</h3>
        <AutoTable rows={d.by_category} cols={[{ key: 'category', label: 'القسم' }, { key: 'c', label: 'عدد العمليات' }, { key: 'amount', label: 'إجمالي العمولة' }]} empty="لا توجد عمولات" />
      </div>
      <div className="card pad">
        <h3 style={{ marginTop: 0 }}>سجل العمولات</h3>
        <AutoTable rows={d.items} cols={[{ key: 'id', label: '#' }, { key: 'order_code', label: 'الطلب' }, { key: 'store_name', label: 'المتجر' }, { key: 'base_amount', label: 'وعاء العمولة' }, { key: 'rate', label: 'النسبة %' }, { key: 'amount', label: 'العمولة' }, { key: 'status', label: 'الحالة' }, { key: 'delivered_at', label: 'تاريخ التسليم' }]} empty="لا توجد عمولات" />
      </div>
    </div>
  );
}

/* ================= Withdrawals ================= */
function AdminWithdrawals() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/withdrawals'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (w, action, note) => {
    try { await api(`/admin/withdrawals/${w.id}`, { method: 'PUT', body: { action, admin_note: note || undefined } }); toast('تم تحديث طلب السحب'); load(); }
    catch (e) { toast(e.message); }
  };
  const reject = (w) => { const note = window.prompt('سبب رفض طلب السحب:', 'راجع بيانات حسابك البنكي'); if (note !== null) act(w, 'reject', note); };
  const paid = (w) => { const note = window.prompt('ملاحظة التحويل (رقم العملية):', ''); if (note !== null) act(w, 'paid', note); };
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="💸" title="لا توجد طلبات سحب" text="طلبات سحب مستحقات التجار ستظهر هنا." />;
  return (
    <div className="stack">
      {items.map((w) => (
        <div className="card pad" key={w.id}>
          <div className="row-between">
            <div>
              <b>{w.store_name}</b> <span className="muted" style={{ fontSize: 13 }}>· {w.merchant_name} · {w.merchant_phone || ''}</span>
              <div className="muted" style={{ fontSize: 12 }}>{dateAr(w.created_at)} · {money(w.amount)}</div>
              {w.note ? <div className="muted" style={{ fontSize: 13 }}>ملاحظة التاجر: {w.note}</div> : null}
              {w.admin_note ? <div className="muted" style={{ fontSize: 13 }}>ملاحظة الإدارة: {w.admin_note}</div> : null}
            </div>
            <div className="row-actions">
              <StatusChip status={w.status} />
              {['pending', 'approved'].includes(w.status) && (
                <>
                  {w.status === 'pending' && <button className="btn sm" onClick={() => act(w, 'approved')}>موافقة</button>}
                  <button className="btn sm" onClick={() => paid(w)}>تم التحويل</button>
                  <button className="btn ghost sm danger" onClick={() => reject(w)}>رفض</button>
                </>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ================= Promotions / Subscriptions / Services / Wholesale ================= */
function AdminPromotions() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/promotions'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (p, action) => {
    try { await api(`/admin/promotions/${p.id}`, { method: 'PUT', body: { action } }); toast('تم التحديث'); load(); }
    catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="🌟" title="لا توجد طلبات تمييز" text="طلبات التجار لتمييز متاجرهم أو منتجاتهم ستظهر هنا." />;
  return (
    <div className="stack">
      {items.map((p) => (
        <div className="card pad" key={p.id}>
          <div className="row-between">
            <div>
              <b>{p.store_name}</b> — {p.type === 'product' ? `تمييز منتج: ${p.product_name || '—'}` : 'تمييز المتجر'}
              <div className="muted" style={{ fontSize: 13 }}>{p.days} يوم · {money(p.amount)} · {dateAr(p.created_at)}</div>
            </div>
            <div className="row-actions">
              <StatusChip status={p.status} />
              {p.status === 'pending' && (
                <>
                  <button className="btn sm" onClick={() => act(p, 'approve')}>موافقة وتنشيط</button>
                  <button className="btn ghost sm danger" onClick={() => act(p, 'reject')}>رفض</button>
                </>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function AdminList({ path, title, cols, children }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { const d = await api(path); setItems(d.items || []); } catch (e) { toast(e.message); } }, [path]);
  useEffect(() => { load(); }, [load]);
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="📄" title={`لا توجد بيانات: ${title}`} text="ستظهر السجلات هنا تلقائيًا." />;
  return <AutoTable rows={items} cols={cols} />;
}

function AdminServices() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const load = useCallback(async () => { try { setD(await api('/admin/services')); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Loader />;
  const update = async (sr, status) => {
    try { await api(`/admin/services/${sr.id}`, { method: 'PUT', body: { status } }); toast('تم التحديث'); load(); }
    catch (e) { toast(e.message); }
  };
  if (!(d.items || []).length) return <Empty icon="🛠️" title="لا توجد طلبات خدمات" text="طلبات التجار لخدمات التصوير والتغليف والتسويق ستظهر هنا." />;
  return (
    <div className="stack">
      {d.items.map((sr) => (
        <div className="card pad" key={sr.id}>
          <div className="row-between">
            <div>
              <b>{sr.store_name}</b> · خدمة: {({ photography: 'تصوير منتجات', packaging: 'تغليف', marketing: 'تسويق رقمي' })[sr.service_type] || sr.service_type}
              <div className="muted" style={{ fontSize: 13 }}>{sr.notes || ''} · {dateAr(sr.created_at)}</div>
            </div>
            <div className="row-actions">
              <StatusChip status={sr.status} />
              {sr.status !== 'done' && <button className="btn sm" onClick={() => update(sr, 'in_progress')}>قيد التنفيذ</button>}
              {sr.status !== 'done' && <button className="btn ghost sm" onClick={() => update(sr, 'done')}>تمّت</button>}
              {sr.status !== 'rejected' && <button className="btn ghost sm danger" onClick={() => update(sr, 'rejected')}>رفض</button>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function AdminWholesale() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/wholesale'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const update = async (wr, status) => {
    try { await api(`/admin/wholesale/${wr.id}`, { method: 'PUT', body: { status } }); toast('تم التحديث'); load(); }
    catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="🏭" title="لا توجد طلبات جملة" text="طلبات المطاعم والفنادق وتجار الجملة ستظهر هنا." />;
  return (
    <div className="stack">
      {items.map((wr) => (
        <div className="card pad" key={wr.id}>
          <div className="row-between">
            <div>
              <b>{wr.business_name}</b> <span className="muted" style={{ fontSize: 13 }}>· {wr.user_name} · {wr.user_email}</span>
              <div className="muted" style={{ fontSize: 13 }}>{wr.business_type || ''} · {wr.governorate || ''} · {wr.phone || ''} · {dateAr(wr.created_at)}</div>
              {wr.details ? <p style={{ margin: '6px 0 0', fontSize: 14 }}>{wr.details}</p> : null}
            </div>
            <StatusChip status={wr.status} />
          </div>
          <div className="row-actions" style={{ marginTop: 10 }}>
            {['contacted', 'quoted', 'closed'].map((s) => (
              <button key={s} className="btn ghost sm" disabled={wr.status === s} onClick={() => update(wr, s)}>
                {{ contacted: 'تم التواصل', quoted: 'تم إرسال عرض', closed: 'إغلاق' }[s]}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ================= Complaints ================= */
function AdminComplaints() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const load = useCallback(async () => { try { const d = await api('/admin/complaints'); setItems(d.items || []); } catch (e) { toast(e.message); } }, []);
  useEffect(() => { load(); }, [load]);
  const [reply, setReply] = useState({});
  const send = async (c, status) => {
    try { await api(`/admin/complaints/${c.id}`, { method: 'PUT', body: { status, reply: reply[c.id] || c.reply || undefined } }); toast('تم حفظ الرد'); load(); }
    catch (e) { toast(e.message); }
  };
  if (!items) return <Loader />;
  if (!items.length) return <Empty icon="💬" title="لا توجد شكاوى" text="رسائل الدعم والشكاوى من العملاء ستظهر هنا." />;
  return (
    <div className="stack">
      {items.map((c) => (
        <div className="card pad" key={c.id}>
          <div className="row-between">
            <div>
              <b>{c.subject}</b> <span className="muted" style={{ fontSize: 13 }}>· {c.customer_name} · {c.customer_email} · {c.customer_phone || ''}</span>
              <div className="muted" style={{ fontSize: 12 }}>{dateAr(c.created_at)}</div>
            </div>
            <StatusChip status={c.status} />
          </div>
          <p style={{ margin: '8px 0' }}>{c.message}</p>
          {c.reply ? <div className="alert" style={{ background: 'var(--beige)', color: 'var(--ink)' }}>الرد الحالي: {c.reply}</div> : null}
          <Field label="الرد على العميل">
            <textarea className="input" rows={2} value={reply[c.id] ?? ''} placeholder={c.reply || 'اكتب ردًا…'} onChange={(e) => setReply({ ...reply, [c.id]: e.target.value })} />
          </Field>
          <div className="row-actions">
            <button className="btn sm" onClick={() => send(c, 'in_review')}>قيد المراجعة</button>
            <button className="btn sm" onClick={() => send(c, 'resolved')}>حل الشكوى وإرسال الرد</button>
            <button className="btn ghost sm" onClick={() => send(c, 'closed')}>إغلاق</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ================= Reports ================= */
function AdminReports() {
  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  const [to, setTo] = useState(today);
  const [d, setD] = useState(null);
  const load = useCallback(async () => {
    try { setD(await api(`/admin/reports${qs({ from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.999Z` })}`)); }
    catch (e) { toast(e.message); }
  }, [from, to]);
  useEffect(() => { load(); }, [load]);
  const exp = async (format) => {
    try { await downloadReport(format, `${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`); }
    catch (e) { toast(e.message); }
  };
  return (
    <div className="stack">
      <div className="card pad">
        <div className="row-actions" style={{ alignItems: 'end' }}>
          <Field label="من تاريخ"><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="إلى تاريخ"><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <button className="btn" onClick={load}>عرض التقرير</button>
          <button className="btn ghost" onClick={() => exp('csv')}>تصدير Excel / CSV</button>
          <button className="btn ghost" onClick={() => exp('pdf')}>تصدير PDF / طباعة</button>
        </div>
      </div>
      {!d ? <Loader /> : (
        <>
          <AutoStats data={d.totals} labels={AL} />
          <div className="card pad">
            <h3 style={{ marginTop: 0 }}>المبيعات حسب القسم</h3>
            <AutoTable rows={d.by_category} cols={[{ key: 'category', label: 'القسم' }, { key: 'sales', label: 'المبيعات' }]} empty="لا توجد مبيعات" />
          </div>
          <div className="card pad">
            <h3 style={{ marginTop: 0 }}>أفضل المتاجر</h3>
            <AutoTable rows={d.top_stores} cols={[{ key: 'store', label: 'المتجر' }, { key: 'sales', label: 'المبيعات' }, { key: 'orders', label: 'عدد الطلبات' }]} empty="لا توجد بيانات" />
          </div>
        </>
      )}
    </div>
  );
}

/* ================= Settings ================= */
const SETTING_FIELDS = [
  { key: 'app_name', label: 'اسم التطبيق', type: 'text' },
  { key: 'currency_symbol', label: 'رمز العملة', type: 'text' },
  { key: 'default_commission', label: 'نسبة العمولة الافتراضية (%)', type: 'number' },
  { key: 'commission_rate_default', label: 'نسبة العمولة الاحتياطية (%)', type: 'number' },
  { key: 'auto_approve_products', label: 'الموافقة التلقائية على منتجات التجار', type: 'bool' },
  { key: 'low_stock_threshold', label: 'حد تنبيه نفاد المخزون', type: 'number' },
  { key: 'min_withdrawal', label: 'الحد الأدنى لطلب السحب (ج.م)', type: 'number' },
  { key: 'agent_fee_per_order', label: 'أجرة مندوب التوصيل لكل طلب (ج.م)', type: 'number' },
  { key: 'featured_product_price_per_day', label: 'سعر تمييز المنتج لليوم (ج.م)', type: 'number' },
  { key: 'featured_store_price_per_day', label: 'سعر تمييز المتجر لليوم (ج.م)', type: 'number' },
  { key: 'payment_online_enabled', label: 'تفعيل الدفع الإلكتروني (عند ربط بوابة دفع)', type: 'bool' },
  { key: 'support_phone', label: 'هاتف خدمة العملاء', type: 'text' },
  { key: 'support_email', label: 'بريد خدمة العملاء', type: 'text' },
  { key: 'delivery_empty_message', label: 'رسالة عند عدم توفر التوصيل للمنطقة', type: 'text' },
  { key: 'subscription_plans', label: 'باقات اشتراك التجار (JSON)', type: 'json' },
  { key: 'merchant_services', label: 'خدمات التجار (JSON)', type: 'json' },
];

function AdminSettings() {
  const toast = useToast();
  const [form, setForm] = useState(null);
  useEffect(() => {
    api('/admin/settings').then((d) => {
      const s = d.settings || {};
      const f = {};
      for (const fd of SETTING_FIELDS) {
        const v = s[fd.key];
        if (fd.type === 'json') f[fd.key] = JSON.stringify(v ?? [], null, 2);
        else if (fd.type === 'bool') f[fd.key] = !!(v === true || v === 1 || v === '1' || v === 'true');
        else f[fd.key] = v ?? '';
      }
      setForm(f);
    }).catch((e) => toast(e.message));
  }, []);
  if (!form) return <Loader />;
  const save = async (e) => {
    e.preventDefault();
    const body = {};
    for (const fd of SETTING_FIELDS) {
      const v = form[fd.key];
      if (fd.type === 'json') {
        try { body[fd.key] = JSON.parse(v || '[]'); } catch { return toast(`صيغة JSON غير صحيحة في: ${fd.label}`); }
      } else if (fd.type === 'number') body[fd.key] = Number(v) || 0;
      else if (fd.type === 'bool') body[fd.key] = !!v;
      else body[fd.key] = v;
    }
    try {
      const d = await api('/admin/settings', { method: 'PUT', body });
      toast('تم حفظ الإعدادات');
      const s = d.settings || {};
      const f = { ...form };
      for (const fd of SETTING_FIELDS) {
        const v = s[fd.key];
        if (fd.type === 'json') f[fd.key] = JSON.stringify(v ?? [], null, 2);
        else if (fd.type === 'bool') f[fd.key] = !!(v === true || v === 1 || v === '1' || v === 'true');
        else f[fd.key] = v ?? '';
      }
      setForm(f);
    } catch (err) { toast(err.message); }
  };
  return (
    <div className="card pad" style={{ maxWidth: 860 }}>
      <h2 style={{ marginTop: 0 }}>إعدادات المنصة</h2>
      <form onSubmit={save}>
        <div className="grid-2">
          {SETTING_FIELDS.filter((f) => f.type !== 'json').map((fd) => (
            <div key={fd.key}>
              {fd.type === 'bool' ? (
                <label className="check" style={{ paddingTop: 26 }}>
                  <input type="checkbox" checked={!!form[fd.key]} onChange={(e) => setForm({ ...form, [fd.key]: e.target.checked })} /> {fd.label}
                </label>
              ) : (
                <Field label={fd.label}>
                  <input className="input" type={fd.type} step={fd.type === 'number' ? '0.01' : undefined} value={form[fd.key]} onChange={(e) => setForm({ ...form, [fd.key]: e.target.value })} />
                </Field>
              )}
            </div>
          ))}
        </div>
        {SETTING_FIELDS.filter((f) => f.type === 'json').map((fd) => (
          <Field key={fd.key} label={fd.label} hint="عدّل الأصناف بحذر — يجب أن تكون مصفوفة JSON صحيحة">
            <textarea className="input" rows={8} dir="ltr" value={form[fd.key]} onChange={(e) => setForm({ ...form, [fd.key]: e.target.value })} style={{ fontFamily: 'monospace', fontSize: 13 }} />
          </Field>
        ))}
        <button className="btn">حفظ الإعدادات</button>
      </form>
    </div>
  );
}

/* ================= Root ================= */
const TABS = [
  { key: 'overview', label: 'نظرة عامة' },
  { key: 'merchants', label: 'التجار' },
  { key: 'products', label: 'المنتجات' },
  { key: 'orders', label: 'الطلبات' },
  { key: 'categories', label: 'الأقسام' },
  { key: 'coupons', label: 'الكوبونات' },
  { key: 'banners', label: 'الإعلانات' },
  { key: 'zones', label: 'التوصيل' },
  { key: 'agents', label: 'المناديب' },
  { key: 'customers', label: 'العملاء' },
  { key: 'commissions', label: 'العمولات' },
  { key: 'withdrawals', label: 'السحوبات' },
  { key: 'promotions', label: 'التمييز' },
  { key: 'subscriptions', label: 'الاشتراكات' },
  { key: 'services', label: 'الخدمات' },
  { key: 'wholesale', label: 'الجملة' },
  { key: 'complaints', label: 'الشكاوى' },
  { key: 'reports', label: 'التقارير' },
  { key: 'settings', label: 'الإعدادات' },
  { key: 'logs', label: 'سجل الإدارة' },
];

export default function AdminApp() {
  const toast = useToast();
  const [tab, setTab] = useState('overview');
  const [cats, setCats] = useState([]);
  const loadCats = useCallback(async () => {
    try { const d = await api('/admin/categories'); setCats(d.items || []); } catch (e) { toast(e.message); }
  }, []);
  useEffect(() => { loadCats(); }, [loadCats]);
  return (
    <div>
      <div className="dash-head">
        <div>
          <h1 style={{ margin: 0 }}>لوحة تحكم إدارة جذور</h1>
          <p className="muted" style={{ margin: '4px 0 0' }}>إدارة التجار والمنتجات والطلبات والعمولات والإعدادات</p>
        </div>
      </div>
      <NavTabs tabs={TABS} current={tab} onChange={setTab} />
      {tab === 'overview' && <Overview onGo={setTab} />}
      {tab === 'merchants' && <AdminMerchants />}
      {tab === 'products' && <AdminProducts cats={cats} />}
      {tab === 'orders' && <AdminOrders />}
      {tab === 'categories' && <AdminCategories onChanged={loadCats} />}
      {tab === 'coupons' && <AdminCoupons />}
      {tab === 'banners' && <AdminBanners />}
      {tab === 'zones' && <AdminZones />}
      {tab === 'agents' && <AdminAgents />}
      {tab === 'customers' && <AdminCustomers />}
      {tab === 'commissions' && <AdminCommissions />}
      {tab === 'withdrawals' && <AdminWithdrawals />}
      {tab === 'promotions' && <AdminPromotions />}
      {tab === 'subscriptions' && (
        <AdminList path="/admin/subscriptions" title="الاشتراكات" cols={[{ key: 'id', label: '#' }, { key: 'store_name', label: 'المتجر' }, { key: 'plan', label: 'الباقة' }, { key: 'price', label: 'السعر' }, { key: 'status', label: 'الحالة' }, { key: 'starts_at', label: 'البداية' }, { key: 'ends_at', label: 'النهاية' }]} />
      )}
      {tab === 'services' && <AdminServices />}
      {tab === 'wholesale' && <AdminWholesale />}
      {tab === 'complaints' && <AdminComplaints />}
      {tab === 'reports' && <AdminReports />}
      {tab === 'settings' && <AdminSettings />}
      {tab === 'logs' && (
        <AdminList path="/admin/audit-logs" title="سجل الإدارة" cols={[{ key: 'id', label: '#' }, { key: 'user_name', label: 'المستخدم' }, { key: 'action', label: 'الإجراء' }, { key: 'entity_type', label: 'النوع' }, { key: 'entity_id', label: 'المعرّف' }, { key: 'created_at', label: 'التاريخ' }]} />
      )}
    </div>
  );
}
