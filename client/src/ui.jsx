import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { api, money } from './api.js';
import { useAuth } from './auth.jsx';

/* ---------- Toast ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <ToastCtx.Provider value={setMsg}>
      {children}
      {msg ? <div className="toast">{msg}</div> : null}
    </ToastCtx.Provider>
  );
}

/* ---------- Cart count ---------- */
const CartCtx = createContext({ count: 0, refresh: () => {} });
export const useCart = () => useContext(CartCtx);
export function CartProvider({ children }) {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    if (!user) { setCount(0); return; }
    try {
      const d = await api('/customer/cart');
      setCount(d.count || 0);
    } catch { setCount(0); }
  }, [user]);
  useEffect(() => { refresh(); }, [refresh]);
  return <CartCtx.Provider value={{ count, refresh }}>{children}</CartCtx.Provider>;
}

/* ---------- Statuses ---------- */
export const STATUS = {
  pending_merchant: { label: 'بانتظار موافقة التاجر', cls: 'orange' },
  accepted: { label: 'تم قبول الطلب', cls: 'blue' },
  preparing: { label: 'قيد التجهيز', cls: 'blue' },
  ready: { label: 'جاهز للاستلام', cls: 'gold' },
  out_for_delivery: { label: 'خرج للتوصيل', cls: 'gold' },
  delivered: { label: 'تم التسليم', cls: '' },
  partially_delivered: { label: 'تم تسليم جزء من الطلب', cls: 'gold' },
  rejected: { label: 'مرفوض', cls: 'red' },
  cancelled: { label: 'ملغي', cls: 'red' },
  pending: { label: 'قيد المراجعة', cls: 'orange' },
  approved: { label: 'معتمد', cls: '' },
  disabled: { label: 'موقوف', cls: 'red' },
  suspended: { label: 'موقوف', cls: 'red' },
  open: { label: 'مفتوحة', cls: 'orange' },
  in_progress: { label: 'قيد المعالجة', cls: 'blue' },
  resolved: { label: 'تم الحل', cls: '' },
  closed: { label: 'مغلقة', cls: 'gray' },
  paid: { label: 'مدفوع', cls: '' },
  active: { label: 'نشط', cls: '' },
};
export function StatusChip({ status }) {
  const s = STATUS[status] || { label: status || '—', cls: 'gray' };
  return <span className={`chip ${s.cls}`}>{s.label}</span>;
}
export function Stars({ value = 0, count }) {
  const full = Math.round(Number(value) || 0);
  return (
    <span className="stars" aria-label={`التقييم ${Number(value || 0).toFixed(1)} من 5`}>
      {'★'.repeat(Math.min(5, full))}{'☆'.repeat(5 - Math.min(5, full))}
      {count !== undefined ? <span className="muted" style={{ marginInlineStart: 6, letterSpacing: 0 }}>({count})</span> : null}
    </span>
  );
}

/* ---------- Brand ---------- */
export function TreeIcon({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M32 6c-6 6-14 8-14 17 0 6 4 10 9 11-4 2-11 3-11 9 0 4 3 7 7 7h4v6h10v-6h4c5 0 8-3 8-8 0-6-7-8-12-10 6-1 10-5 10-11 0-8-8-9-15-15Z" fill="#C69A45" />
      <path d="M32 40v18M32 50c-4-2-6-5-7-9M32 46c4-2 7-4 9-8" stroke="#F7EBDD" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
export function Logo({ small }) {
  return (
    <Link to="/" className="brand" aria-label="جذور – الصفحة الرئيسية">
      <span className="brand-mark" style={small ? { width: 36, height: 36, borderRadius: 12 } : undefined}><TreeIcon size={small ? 24 : 30} /></span>
      <span>
        جذور
        {!small && <small>من قلب سينا.. لكل مصر</small>}
      </span>
    </Link>
  );
}

/* ---------- Header / Footer ---------- */
export function Header() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(0);
  const nav = useNavigate();
  useEffect(() => {
    if (!user) { setUnread(0); return; }
    api('/notifications/unread-count').then((d) => setUnread(d.count || 0)).catch(() => {});
  }, [user]);
  const submit = (e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); };
  const dashPath = user?.role === 'admin' ? '/admin' : user?.role === 'merchant' ? '/merchant' : user?.role === 'delivery' ? '/delivery' : '/profile';
  return (
    <>
      <div className="topbar">
        <div className="container">
          <span>🚚 توصيل لكل محافظات مصر — ومن قلب سينا للعالم</span>
          <span>الدفع عند الاستلام متاح | دعم فني يوميًا</span>
        </div>
      </div>
      <header className="header">
        <div className="container">
          <Logo />
          <form className="searchbar" onSubmit={submit} role="search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن منتج، متجر، قسم..." aria-label="بحث" />
            <button type="submit">بحث</button>
          </form>
          <div className="row" style={{ gap: 8 }}>
            <Link to={user ? '/notifications' : '/login'} className="iconbtn" title="الإشعارات" aria-label="الإشعارات">
              🔔{unread > 0 ? <span className="badge-count">{unread}</span> : null}
            </Link>
            <Link to="/cart" className="iconbtn" title="السلة" aria-label="سلة التسوق">
              🛒{count > 0 ? <span className="badge-count">{count}</span> : null}
            </Link>
            {user ? (
              <>
                <Link to={dashPath} className="btn ghost sm">{user.role === 'customer' ? 'حسابي' : user.role === 'merchant' ? 'لوحة التاجر' : user.role === 'admin' ? 'لوحة الإدارة' : 'لوحة المندوب'}</Link>
                <button type="button" className="btn outline sm" onClick={() => { logout(); nav('/'); }}>خروج</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn sm">دخول</Link>
                <Link to="/register" className="btn gold sm">حساب جديد</Link>
              </>
            )}
          </div>
        </div>
      </header>
    </>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div>
          <h3 style={{ color: '#fff', marginBottom: 8 }}>🌳 جذور – Jozour</h3>
          <p style={{ margin: 0, opacity: .85, fontSize: '.9rem' }}>منصة سوق للمنتجات السيناوية والمحلية. تسوق بذكاء.. وادعم منتجاتنا الأصيلة.</p>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <b>الأقسام</b>
          <Link to="/category/attara">العطارة والأعشاب</Link>
          <Link to="/category/zaytoun">زيت الزيتون والمنتجات السيناوية</Link>
          <Link to="/category/tatreez">التطريز والمشغولات اليدوية</Link>
          <Link to="/category/asamak">الأسماك والمأكولات البحرية</Link>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <b>حسابي</b>
          <Link to="/orders">طلباتي</Link>
          <Link to="/favorites">المفضلة</Link>
          <Link to="/support">الدعم والشكاوى</Link>
          <Link to="/merchant/register">انضم كتاجر</Link>
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <b>عن جذور</b>
          <span>الدفع عند الاستلام (وبوابات إلكترونية قريبًا)</span>
          <span>توصيل منطقة تلو الأخرى برسوم واضحة</span>
          <span>© {new Date().getFullYear()} جذور</span>
        </div>
      </div>
    </footer>
  );
}

/* ---------- Product card ---------- */
export function ProductCard({ p, onAdded }) {
  const { user } = useAuth();
  const { refresh } = useCart();
  const toast = useToast();
  const nav = useNavigate();
  const [fav, setFav] = useState(!!p.is_favorite);
  const [busy, setBusy] = useState(false);
  const img = p.images?.[0] || '/images/placeholder.svg';
  const hasOffer = p.discount_price != null && p.discount_price < p.price;
  const offPct = hasOffer ? Math.round(((p.price - p.discount_price) / p.price) * 100) : 0;

  const addToCart = async () => {
    if (!user) { nav('/login'); return; }
    setBusy(true);
    try {
      const d = await api('/customer/cart/items', { method: 'POST', body: { product_id: p.id, qty: 1, options: p.quick_options || undefined } });
      toast(d.message || 'تمت الإضافة إلى السلة 🛒');
      await refresh();
      onAdded?.(d);
    } catch (e) { toast(e.message); }
    setBusy(false);
  };
  const toggleFav = async () => {
    if (!user) { nav('/login'); return; }
    try {
      if (fav) { await api(`/customer/favorites/${p.id}`, { method: 'DELETE' }); setFav(false); toast('تمت الإزالة من المفضلة'); }
      else { await api('/customer/favorites', { method: 'POST', body: { product_id: p.id } }); setFav(true); toast('أضيف إلى المفضلة ❤️'); }
    } catch (e) { toast(e.message); }
  };

  return (
    <article className="prod-card">
      <Link to={`/product/${p.id}`} className="thumb">
        <img src={img} alt={p.name} loading="lazy" />
        {hasOffer ? <span className="chip gold">خصم {offPct}%</span> : p.is_featured ? <span className="chip">مميز</span> : p.is_made_to_order ? <span className="chip blue">حسب الطلب</span> : null}
      </Link>
      <button type="button" className="fav" onClick={toggleFav} aria-label={fav ? 'إزالة من المفضلة' : 'أضف للمفضلة'}>{fav ? '❤️' : '🤍'}</button>
      <div className="prod-body">
        <Link to={`/store/${p.store?.id}`} className="muted" style={{ fontSize: '.78rem' }}>🏪 {p.store?.name}</Link>
        <h3><Link to={`/product/${p.id}`}>{p.name}</Link></h3>
        <div className="between" style={{ gap: 6 }}>
          <Stars value={p.rating_avg} count={p.rating_count} />
          <span className="muted" style={{ fontSize: '.75rem' }}>{p.unit_label}</span>
        </div>
        <div className="prod-price">
          <b>{money(p.effective_price)}</b>
          {hasOffer ? <s>{money(p.price)}</s> : null}
        </div>
        <button type="button" className="btn sm block" onClick={addToCart} disabled={busy || p.stock <= 0}>
          {p.stock <= 0 ? 'غير متوفر' : busy ? 'جاري الإضافة...' : 'أضف للسلة'}
        </button>
      </div>
    </article>
  );
}

export function ProductGrid({ items, title, seeAll, empty = 'لا توجد منتجات لعرضها' }) {
  return (
    <section className="section">
      {title ? (
        <div className="section-head">
          <h2>{title}</h2>
          {seeAll ? <Link className="link" to={seeAll}>عرض الكل ←</Link> : null}
        </div>
      ) : null}
      {items?.length ? <div className="grid g4">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div> : <div className="empty"><div className="big">🧺</div>{empty}</div>}
    </section>
  );
}

export function Loader() { return <div className="spinner" role="status" aria-label="جاري التحميل" />; }
export function Empty({ icon = '📦', title, text, action }) {
  return (
    <div className="empty">
      <div className="big">{icon}</div>
      <h3 style={{ color: 'var(--green-dark)' }}>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}
export function Modal({ title, onClose, children }) {
  return (
    <div className="modal-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="between" style={{ marginBottom: 12 }}>
          <h3 style={{ color: 'var(--green-dark)' }}>{title}</h3>
          <button type="button" className="iconbtn" onClick={onClose} aria-label="إغلاق">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Field({ label, hint, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}
export function Stat({ label, value, tone = '' }) {
  return <div className={`stat ${tone}`}><div className="label">{label}</div><div className="value">{value}</div></div>;
}
export function ImageUploader({ value = [], onChange, multiple = true }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setBusy(true); setErr('');
    try {
      const urls = [];
      for (const f of files.slice(0, multiple ? 6 : 1)) {
        const d = await (await import('./api.js')).uploadImage(f);
        urls.push(d.url);
      }
      onChange(multiple ? [...value, ...urls].slice(0, 8) : urls.slice(0, 1));
    } catch (e2) { setErr(e2.message); }
    setBusy(false);
  };
  return (
    <div>
      <div className="row">
        {value.map((url, i) => (
          <div key={url + i} style={{ position: 'relative' }}>
            <img src={url} alt="صورة" style={{ width: 84, height: 66, objectFit: 'cover', borderRadius: 12, border: '1px solid var(--line)' }} />
            <button type="button" className="btn danger sm" style={{ position: 'absolute', top: -6, insetInlineEnd: -6, padding: '2px 8px' }} onClick={() => onChange(value.filter((_, idx) => idx !== i))} aria-label="حذف الصورة">✕</button>
          </div>
        ))}
        <label className="btn ghost sm" style={{ cursor: 'pointer' }}>
          {busy ? 'جاري الرفع...' : '📷 رفع صورة'}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple={multiple} onChange={pick} style={{ display: 'none' }} />
        </label>
      </div>
      {err ? <div className="alert err" style={{ marginTop: 8 }}>{err}</div> : null}
    </div>
  );
}
export function NavTabs({ tabs, current, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={current === t.key} className={`tab ${current === t.key ? 'on' : ''}`} onClick={() => onChange(t.key)}>{t.label}</button>
      ))}
    </div>
  );
}
export { NavLink };
