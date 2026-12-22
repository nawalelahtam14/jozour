import { useEffect, useState } from 'react';
import { api, dateAr, money } from '../api.js';
import { Empty, Field, Loader, Modal, NavTabs, Stat, StatusChip, useToast } from '../ui.jsx';

function TaskCard({ t, onAction }) {
  const [note, setNote] = useState('');
  const [showFail, setShowFail] = useState(false);
  const cold = t.is_cold_chain;
  return (
    <div className="card pad">
      <div className="row between wrap">
        <div><strong>طلب {t.order_code || `#${t.id}`}</strong> <span className="muted small">— {t.store_name}</span></div>
        <div className="row gap">{cold && <span className="cold-chip">🧊 مبرد</span>}<StatusChip status={t.status} /></div>
      </div>
      <div className="grid-2" style={{ marginTop: 10 }}>
        <div>
          <div className="muted small">بيانات العميل</div>
          <div><strong>{t.customer_name}</strong> — {t.customer_phone}</div>
          <div className="muted small">{t.governorate} / {t.city} / {t.area}</div>
          <div className="muted small">{t.details}</div>
          {t.notes && <div className="muted small">ملاحظات: {t.notes}</div>}
        </div>
        <div>
          <div className="muted small">المتجر / الاستلام</div>
          <div><strong>{t.store_name}</strong></div>
          <div className="muted small">{t.store_address || '—'} {t.store_phone ? `• ${t.store_phone}` : ''}</div>
          <div className="muted small">الدفع: {t.payment_method === 'cod' ? `عند الاستلام (${money(t.order_total)})` : 'إلكتروني'} • رسوم التوصيل: {money(t.delivery_fee)}</div>
        </div>
      </div>
      <div className="stack" style={{ marginTop: 8 }}>
        {t.items?.map((it) => (
          <div className="sum-item" key={it.id}><span>{it.product_name} ×{it.qty}</span><span className="muted small">{it.variant_label || ''}</span></div>
        ))}
      </div>
      {t.delivery_note && <div className="warn-text">ملاحظة: {t.delivery_note}</div>}
      <div className="row gap wrap" style={{ marginTop: 12 }}>
        {t.status === 'accepted' && <button className="btn btn-primary btn-sm" onClick={() => onAction(t, 'accept')}>قبول مهمة التوصيل</button>}
        {['accepted', 'preparing', 'ready'].includes(t.status) && <button className="btn btn-primary btn-sm" onClick={() => onAction(t, 'pickup')}>استلمت الطلب — بدء التوصيل</button>}
        {t.status === 'out_for_delivery' && (
          <>
            <button className="btn btn-primary btn-sm" onClick={() => onAction(t, 'deliver')}>تأكيد تسليم الطلب للعميل</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowFail(true)}>تعذر التسليم</button>
          </>
        )}
        {t.status === 'pending_merchant' && <span className="muted small">بانتظار موافقة التاجر قبل إسناد التوصيل النهائي</span>}
        {t.delivered_at && <span className="muted small">تم التسليم: {dateAr(t.delivered_at)}</span>}
      </div>
      {showFail && (
        <Modal title="تسجيل تعذر التسليم" onClose={() => setShowFail(false)}>
          <Field label="السبب"><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: العميل غير متواجد / العنوان غير صحيح" /></Field>
          <button className="btn btn-danger" onClick={() => { setShowFail(false); onAction(t, 'fail', note); }}>تأكيد</button>
        </Modal>
      )}
    </div>
  );
}

export default function DeliveryApp() {
  const toast = useToast();
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState('active');
  const [tasks, setTasks] = useState(null);
  const [earnings, setEarnings] = useState(null);

  const loadMe = () => api('/delivery/me').then(setMe).catch((e) => toast(e.message, 'error'));
  const loadTasks = () => api(`/delivery/tasks?filter=${tab}`).then((r) => setTasks(r.items)).catch((e) => { toast(e.message, 'error'); setTasks([]); });
  useEffect(() => { loadMe(); }, []);
  useEffect(() => { setTasks(null); loadTasks(); if (tab === 'history') api('/delivery/earnings').then(setEarnings).catch(() => {}); }, [tab]);

  const act = async (t, action, note) => {
    try {
      const r = await api(`/delivery/tasks/${t.id}/${action}`, { method: 'POST', body: note ? { note } : {} });
      toast(r.message || 'تم تحديث المهمة');
      loadTasks(); loadMe();
    } catch (e) { toast(e.message, 'error'); }
  };

  if (!me) return <div className="container page"><Loader /></div>;
  return (
    <div className="container page">
      <div className="page-head"><div><h1>لوحة مندوب التوصيل</h1><div className="muted small">{me.agent?.name} — {me.agent?.governorate} / {me.agent?.city}</div></div></div>
      <div className="stats-grid">
        <Stat label="مهام جارية" value={me.stats.active} />
        <Stat label="تم تسليمها" value={me.stats.completed} tone="ok" />
        <Stat label="رسوم المهمة" value={money(me.stats.fee_per_order)} />
        <Stat label="إجمالي المستحقات" value={money(me.stats.total_earnings)} tone="gold" />
      </div>
      <NavTabs current={tab} onChange={setTab} tabs={[{ key: 'active', label: 'مهامي الحالية' }, { key: 'history', label: 'سجل التوصيلات' }]} />
      {tab === 'history' && earnings && (
        <div className="card pad" style={{ marginBottom: 14 }}>
          <strong>إجمالي المستحقات: {money(earnings.total_earnings)}</strong> عن {earnings.completed} مهمة مكتملة
        </div>
      )}
      {!tasks ? <Loader /> : !tasks.length ? (
        <Empty icon="🛵" title="لا توجد مهام حاليًا" text={tab === 'active' ? 'المهام المسندة إليك من الإدارة ستظهر هنا.' : 'سجل التوصيلات المكتملة سيظهر هنا.'} />
      ) : (
        <div className="stack">{tasks.map((t) => <TaskCard key={t.id} t={t} onAction={act} />)}</div>
      )}
    </div>
  );
}
