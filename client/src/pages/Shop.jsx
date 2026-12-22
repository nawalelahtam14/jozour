import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, money, dayAr } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Empty, Loader, Logo, ProductCard, ProductGrid, Stars, TreeIcon, useCart, useToast } from '../ui.jsx';

const CAT_ICON = { attara: '🌿', olive: '🫒', handmade: '🧵', fish: '🐟' };
const catIcon = (slug) => CAT_ICON[slug] || '🌿';

/* ============ Splash & Onboarding ============ */
export function Splash() {
  return (
    <div className="splash">
      <div>
        <div className="tree"><TreeIcon size={78} /></div>
        <h1 style={{ color: 'var(--green-dark)', fontSize: '2.2rem', marginBottom: 4 }}>جذور</h1>
        <p style={{ color: 'var(--brown)', margin: 0, fontSize: '1.05rem' }}>من قلب سينا.. لكل مصر</p>
        <p className="muted" style={{ marginTop: 10 }}>تسوق بذكاء.. وادعم منتجاتنا الأصيلة</p>
      </div>
    </div>
  );
}

const SLIDES = [
  { img: '/images/banner-herbs.svg', title: 'اكتشف المنتجات السيناوية الأصيلة', text: 'أعشاب وتوابل وزيت زيتون وعسل وتمور ومشغولات يدوية وأسماك طازجة من قلب سينا.' },
  { img: '/images/banner-olive.svg', title: 'تسوق من أصحاب المحلات والحرفيين', text: 'متاجر موثقة بعد مراجعة الإدارة، تختار منها منتجاتك وتدعم أهلها مباشرة.' },
  { img: '/images/banner-fish.svg', title: 'منتجاتك المفضلة توصلك لحد باب البيت', text: 'توصيل سريع داخل سيناء وكل المحافظات، مع متابعة لحظية لحالة طلبك.' },
];
export function Onboarding({ onFinish }) {
  const [i, setI] = useState(0);
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;
  return (
    <div className="onboard">
      <img className="art" src={s.img} alt={s.title} />
      <h2>{s.title}</h2>
      <p>{s.text}</p>
      <div className="hero-dots" style={{ justifyContent: 'center' }}>
        {SLIDES.map((_, idx) => <button key={idx} className={idx === i ? 'on' : ''} onClick={() => setI(idx)} aria-label={`الشريحة ${idx + 1}`} />)}
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn ghost" onClick={onFinish}>تخطي</button>
        <button type="button" className="btn" onClick={() => (last ? onFinish() : setI(i + 1))}>{last ? 'ابدأ التسوق' : 'التالي'}</button>
      </div>
    </div>
  );
}

/* ============ Home ============ */
export function Home() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    api('/home', { auth: false }).then(setData).catch((e) => setErr(e.message));
  }, []);
  const banners = data?.banners || [];
  useEffect(() => {
    if (banners.length < 2) return;
    const t = setInterval(() => setSlide((i) => (i + 1) % banners.length), 5000);
    return () => clearInterval(t);
  }, [banners.length]);

  if (err) return <div className="container page"><div className="alert err">{err}</div></div>;
  if (!data) return <Loader />;
  const banner = banners[slide % (banners.length || 1)];
  const settings = data.settings || {};

  return (
    <div className="container">
      <section style={{ paddingTop: 20 }}>
        <div className="hero">
          <div className="hero-inner">
            <div>
              <span className="eyebrow">🌳 جذور – {settings.tagline || 'من قلب سينا.. لكل مصر'}</span>
              <h1>{banner?.title || 'من قلب سينا.. لكل مصر'}</h1>
              <p>{user?.name ? `أهلًا ${user.name}! ` : ''}{banner?.subtitle || settings.slogan || 'تسوق بذكاء.. وادعم منتجاتنا الأصيلة'}</p>
              <div className="row">
                <Link className="btn gold" to={banner?.link || '/category/attara'}>تسوق الآن</Link>
                <Link className="btn outline" to="/category/olive" style={{ background: 'rgba(255,255,255,.92)' }}>منتجات سينا</Link>
              </div>
              {banners.length > 1 ? (
                <div className="hero-dots">
                  {banners.map((_, i) => <button key={i} className={i === slide % banners.length ? 'on' : ''} onClick={() => setSlide(i)} aria-label={`بانر ${i + 1}`} />)}
                </div>
              ) : null}
            </div>
            <img className="hero-art" src={banner?.image_url || '/images/banner-herbs.svg'} alt={banner?.title || 'جذور'} />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>أقسام جذور</h2></div>
        <div className="cat-grid">
          {data.categories.map((c) => (
            <Link key={c.id} className="cat-tile" to={`/category/${c.slug}`}>
              <div className="cat-icon">{catIcon(c.slug)}</div>
              <div>
                <strong>{c.name}</strong>
                <small>{c.tagline || `${c.subcategories?.length || 0} تصنيف فرعي`}</small>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {data.offers?.length ? <ProductGrid title="العروض والخصومات 🔥" items={data.offers} seeAll="/search?discounted=1" /> : null}
      <ProductGrid title="الأكثر مبيعًا" items={data.bestsellers} seeAll="/search?sort=bestseller" />
      <ProductGrid title="منتجات مختارة من سينا 🏜️" items={data.sina} seeAll="/search?sina=1" />
      <ProductGrid title="وصل حديثًا" items={data.newest} seeAll="/search?sort=newest" />

      <section className="section">
        <div className="section-head"><h2>متاجر مميزة</h2></div>
        <div className="grid g3">
          {data.featuredStores.map((s) => (
            <Link key={s.id} to={`/store/${s.id}`} className="card" style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <img src={s.logo_url || '/images/placeholder.svg'} alt={s.name} style={{ width: 74, height: 74, borderRadius: 18, objectFit: 'cover', background: 'var(--beige)' }} />
              <div style={{ flex: 1 }}>
                <div className="row" style={{ gap: 6 }}>
                  <strong style={{ color: 'var(--green-dark)' }}>{s.name}</strong>
                  {s.active_promos > 0 ? <span className="chip gold">مميز</span> : null}
                </div>
                <div className="muted" style={{ fontSize: '.82rem' }}>{s.category_name} • {s.governorate}</div>
                <Stars value={s.rating_avg} count={s.rating_count} />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <ProductGrid title="الأعلى تقييمًا ⭐" items={data.topRated} seeAll="/search?sort=rating" />
    </div>
  );
}

/* ============ Category ============ */
const SORTS = [
  { key: 'newest', label: 'الأحدث' },
  { key: 'bestseller', label: 'الأكثر مبيعًا' },
  { key: 'rating', label: 'الأعلى تقييمًا' },
  { key: 'price_asc', label: 'السعر: من الأقل للأعلى' },
  { key: 'price_desc', label: 'السعر: من الأعلى للأقل' },
];

export function CategoryPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const [cats, setCats] = useState([]);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const sub = params.get('sub') || '';
  const sort = params.get('sort') || 'newest';
  const page = Number(params.get('page') || 1);

  useEffect(() => { api('/categories', { auth: false }).then((d) => setCats(d.categories || [])).catch(() => {}); }, []);
  useEffect(() => {
    setLoading(true);
    api(`/products${new URLSearchParams({ category: slug, sort, page: String(page), limit: '12', ...(sub ? { subcategory: sub } : {}) }).toString().replace(/^/, '?')}`, { auth: false })
      .then(setRes).catch(() => setRes({ items: [], total: 0, pages: 1 })).finally(() => setLoading(false));
  }, [slug, sub, sort, page]);

  const cat = cats.find((c) => c.slug === slug);
  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); if (k !== 'page') p.delete('page'); setParams(p); };

  return (
    <div className="container page">
      <div className="between" style={{ marginBottom: 14 }}>
        <div>
          <h1 className="page-title">{catIcon(slug)} {cat?.name || slug}</h1>
          <p className="muted" style={{ margin: 0 }}>{cat?.tagline || 'تصفح المنتجات المتاحة'} {res ? `• ${res.total} منتج` : ''}</p>
        </div>
        <select className="pill" value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="ترتيب المنتجات" style={{ padding: '10px 14px' }}>
          {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>

      {cat?.subcategories?.length ? (
        <div className="pill-row" style={{ marginBottom: 18 }}>
          <button type="button" className={`pill ${sub ? '' : 'on'}`} onClick={() => set('sub', '')}>الكل</button>
          {cat.subcategories.map((s) => (
            <button key={s.id} type="button" className={`pill ${sub === s.slug ? 'on' : ''}`} onClick={() => set('sub', s.slug)}>{s.name}</button>
          ))}
        </div>
      ) : null}

      {loading ? <Loader /> : res?.items?.length ? (
        <>
          <div className="grid g4">{res.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          {res.pages > 1 ? (
            <div className="row" style={{ justifyContent: 'center', marginTop: 22 }}>
              <button type="button" className="btn outline sm" disabled={page <= 1} onClick={() => set('page', String(page - 1))}>السابق</button>
              <span className="muted">صفحة {page} من {res.pages}</span>
              <button type="button" className="btn outline sm" disabled={page >= res.pages} onClick={() => set('page', String(page + 1))}>التالي</button>
            </div>
          ) : null}
        </>
      ) : <Empty icon="🧺" title="لا توجد منتجات في هذا القسم بعد" text="جرّب قسمًا آخر أو تصنيفًا فرعيًا مختلفًا." />}
    </div>
  );
}

/* ============ Product details ============ */
export function ProductPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { refresh } = useCart();
  const toast = useToast();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [imgIdx, setImgIdx] = useState(0);
  const [variantId, setVariantId] = useState(null);
  const [weight, setWeight] = useState('');
  const [color, setColor] = useState('');
  const [size, setSize] = useState('');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [fav, setFav] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });
  const [reviewMsg, setReviewMsg] = useState('');

  const load = () => api(`/products/${id}`, { auth: true }).then((d) => {
    setData(d);
    setFav(!!d.product.is_favorite);
    const v0 = d.product.variants?.[0];
    setVariantId(v0 ? v0.id : null);
    setWeight(v0?.kind === 'weight' ? v0.label : '');
    setColor(d.product.colors?.[0] || '');
    setSize(d.product.sizes?.[0] || '');
  }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]);

  if (err) return <div className="container page"><Empty icon="🔍" title="المنتج غير متاح" text={err} action={<Link className="btn" to="/" style={{ marginTop: 12 }}>الرئيسية</Link>} /></div>;
  if (!data) return <Loader />;
  const p = data.product;
  const variants = p.variants || [];
  const chosen = variants.find((v) => v.id === variantId) || null;
  const unitPrice = chosen ? Number(chosen.price) : Number(p.discount_price ?? p.price);
  const basePrice = chosen ? Number(chosen.price) : Number(p.price);
  const stock = chosen ? chosen.stock : p.stock;
  const kgMode = !chosen && p.unit_label === 'كجم';
  const weightNum = kgMode ? Number(weight) || 0 : 0;
  const effectiveQty = kgMode ? weightNum : qty;
  const total = unitPrice * effectiveQty;

  const addToCart = async () => {
    if (!user) { nav('/login'); return; }
    if (kgMode && !(weightNum > 0)) { toast('أدخل الوزن المطلوب بالكيلوجرام'); return; }
    if (stock <= 0) { toast('هذا المنتج غير متوفر حاليًا'); return; }
    const options = {};
    if (color) options.color = color;
    if (size) options.size = size;
    if (note.trim()) options.note = note.trim();
    setBusy(true);
    try {
      const d = await api('/customer/cart/items', { method: 'POST', body: { product_id: p.id, variant_id: chosen?.id || null, qty: kgMode ? 1 : qty, weight_kg: kgMode ? weightNum : undefined, options } });
      toast(d.message || 'تمت الإضافة إلى السلة 🛒');
      await refresh();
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
  const submitReview = async (e) => {
    e.preventDefault();
    setReviewMsg('');
    try {
      await api(`/products/${p.id}/reviews`, { method: 'POST', body: reviewForm });
      setReviewMsg('تم إرسال تقييمك، شكرًا لك!');
      load();
    } catch (e2) { setReviewMsg(e2.message); }
  };

  return (
    <div className="container page">
      <nav className="muted" style={{ fontSize: '.84rem', marginBottom: 12 }}>
        <Link to="/">الرئيسية</Link> / <Link to={`/category/${p.category.slug}`}>{p.category.name}</Link>
        {p.subcategory ? <> / <Link to={`/category/${p.category.slug}?sub=${p.subcategory.slug}`}>{p.subcategory.name}</Link></> : null}
      </nav>

      <div className="two-col">
        <div className="stack" style={{ gap: 18 }}>
          <div className="card">
            <div className="gallery" style={{ marginBottom: 18 }}>
              <div className="main"><img src={p.images[imgIdx] || '/images/placeholder.svg'} alt={p.name} /></div>
              {p.images.length > 1 ? (
                <div className="thumbs">
                  {p.images.map((u, i) => <img key={u + i} src={u} className={i === imgIdx ? 'on' : ''} onClick={() => setImgIdx(i)} alt={`${p.name} صورة ${i + 1}`} />)}
                </div>
              ) : null}
            </div>
            <div className="row" style={{ gap: 8 }}>
              <h1 className="page-title" style={{ margin: 0 }}>{p.name}</h1>
              {p.is_made_to_order ? <span className="chip blue">يُصنع حسب الطلب</span> : null}
              {p.is_cold_chain ? <span className="chip blue">سلسلة تبريد</span> : null}
              {p.is_featured ? <span className="chip gold">مميز</span> : null}
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <Stars value={p.rating_avg} count={p.rating_count} />
              <span className="muted">• {p.sales_count || 0} عملية شراء</span>
            </div>

            {p.description ? <p style={{ marginTop: 14 }}>{p.description}</p> : null}

            <div className="divider" />
            <div className="grid g3" style={{ gap: 10 }}>
              {p.origin ? <div><b className="muted" style={{ fontSize: '.8rem' }}>المصدر</b><div>{p.origin}</div></div> : null}
              {p.brand ? <div><b className="muted" style={{ fontSize: '.8rem' }}>العلامة التجارية</b><div>{p.brand}</div></div> : null}
              {p.packaging ? <div><b className="muted" style={{ fontSize: '.8rem' }}>طريقة التعبئة</b><div>{p.packaging}</div></div> : null}
              {p.production_date ? <div><b className="muted" style={{ fontSize: '.8rem' }}>تاريخ الإنتاج</b><div>{p.production_date}</div></div> : null}
              {p.expiry_date ? <div><b className="muted" style={{ fontSize: '.8rem' }}>تاريخ الصلاحية</b><div>{p.expiry_date}</div></div> : null}
              {p.fish_state ? <div><b className="muted" style={{ fontSize: '.8rem' }}>حالة المنتج</b><div>{p.fish_state === 'fresh' ? 'طازج' : 'مجمّد'}</div></div> : null}
              {p.catch_source ? <div><b className="muted" style={{ fontSize: '.8rem' }}>مكان الصيد / المصدر</b><div>{p.catch_source}</div></div> : null}
              {p.available_hours ? <div><b className="muted" style={{ fontSize: '.8rem' }}>مواعيد التوفر</b><div>{p.available_hours}</div></div> : null}
              {p.prep_days ? <div><b className="muted" style={{ fontSize: '.8rem' }}>مدة التجهيز</b><div>{p.prep_days} يوم</div></div> : null}
              <div><b className="muted" style={{ fontSize: '.8rem' }}>الكمية المتاحة</b><div>{stock > 0 ? `${stock} ${p.unit_label}` : 'غير متوفر حاليًا'}</div></div>
            </div>
            {p.cleaned_option || p.cutting_available ? (
              <div className="row" style={{ marginTop: 10 }}>
                {p.cleaned_option ? <span className="chip">متاح منظف</span> : null}
                {p.cutting_available ? <span className="chip">متاح التقطيع</span> : null}
              </div>
            ) : null}

            <div className="divider" />
            <h3 style={{ color: 'var(--green-dark)', marginBottom: 8 }}>المتجر البائع</h3>
            <div className="row" style={{ gap: 12 }}>
              <img src={data.store?.logo_url || '/images/placeholder.svg'} alt={data.store?.name} style={{ width: 56, height: 56, borderRadius: 16, objectFit: 'cover' }} />
              <div style={{ flex: 1 }}>
                <Link to={`/store/${data.store?.id}`}><b>{data.store?.name}</b></Link>
                <div className="muted" style={{ fontSize: '.84rem' }}>{data.store?.governorate} • {data.store?.city}</div>
              </div>
              <Link className="btn ghost sm" to={`/store/${data.store?.id}`}>زيارة المتجر</Link>
            </div>
            {data.storeZones?.length ? (
              <p className="muted" style={{ fontSize: '.82rem', marginBottom: 0, marginTop: 10 }}>
                🚚 مناطق التوصيل: {data.storeZones.map((z) => `${z.city} - ${z.area}`).join('، ')}
              </p>
            ) : null}
            {p.is_made_to_order ? (
              <div className="alert info" style={{ marginTop: 12 }}>
                هذا المنتج يُصنع خصيصًا لك. أضف تفاصيل التصميم/المقاس في الملاحظات أو أرسل طلب تصميم خاص من صفحة المتجر بعد الطلب.
              </div>
            ) : null}
          </div>

          <div className="card">
            <h3 style={{ color: 'var(--green-dark)', marginBottom: 12 }}>تقييمات العملاء ({data.reviews.length})</h3>
            {data.reviews.length ? (
              <div className="stack">
                {data.reviews.map((r) => (
                  <div key={r.id} className="notif-item">
                    <div className="between"><b>{r.user_name}</b><span className="muted" style={{ fontSize: '.78rem' }}>{dayAr(r.created_at)}</span></div>
                    <Stars value={r.rating} />
                    {r.comment ? <p style={{ margin: '6px 0 0' }}>{r.comment}</p> : null}
                  </div>
                ))}
              </div>
            ) : <p className="muted">لا توجد تقييمات بعد. كن أول من يقيّم المنتج بعد استلامه.</p>}
            {user?.role === 'customer' ? (
              <form onSubmit={submitReview} style={{ marginTop: 16 }}>
                <h4 style={{ color: 'var(--green-dark)' }}>أضف تقييمك</h4>
                <div className="row">
                  {[5, 4, 3, 2, 1].map((n) => (
                    <button key={n} type="button" className={`pill ${reviewForm.rating === n ? 'on' : ''}`} onClick={() => setReviewForm({ ...reviewForm, rating: n })}>{n} ★</button>
                  ))}
                </div>
                <div className="field" style={{ marginTop: 10 }}>
                  <textarea rows={2} placeholder="اكتب رأيك في المنتج (اختياري)" value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} />
                </div>
                <button className="btn sm" type="submit">إرسال التقييم</button>
                {reviewMsg ? <div className="alert info" style={{ marginTop: 8 }}>{reviewMsg}</div> : null}
                <p className="muted" style={{ fontSize: '.78rem', marginBottom: 0 }}>يمكن التقييم بعد استلام طلب تم تسليمه يحتوي هذا المنتج.</p>
              </form>
            ) : null}
          </div>
        </div>

        <aside className="stack" style={{ position: 'sticky', top: 86 }}>
          <div className="card">
            <div className="row" style={{ gap: 8, alignItems: 'baseline' }}>
              <b style={{ fontSize: '1.6rem', color: 'var(--green-dark)' }}>{money(unitPrice)}</b>
              {!chosen && p.discount_price != null && p.discount_price < p.price ? <s className="muted">{money(p.price)}</s> : null}
              <span className="muted">/ {chosen ? chosen.label : p.unit_label}</span>
            </div>

            {variants.length ? (
              <div style={{ marginTop: 12 }}>
                <b style={{ fontSize: '.88rem', color: 'var(--green-dark)' }}>اختر {variants[0].kind === 'size' ? 'المقاس' : 'الوزن / الحجم'}</b>
                <div className="pill-row" style={{ marginTop: 6 }}>
                  {variants.map((v) => (
                    <button key={v.id} type="button" className={`pill ${variantId === v.id ? 'on' : ''}`} disabled={v.stock <= 0} onClick={() => { setVariantId(v.id); if (v.kind === 'weight') setWeight(v.label); }}>
                      {v.label} — {money(v.price)}{v.stock <= 0 ? ' (غير متوفر)' : ''}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {kgMode ? (
              <div className="field" style={{ marginTop: 12 }}>
                <label>الوزن المطلوب (كجم)</label>
                <input type="number" min="0.25" step="0.25" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="مثال: 1.5" />
                <small>يُحسب السعر النهائي حسب الوزن.</small>
              </div>
            ) : null}

            {p.colors?.length ? (
              <div style={{ marginTop: 12 }}>
                <b style={{ fontSize: '.88rem', color: 'var(--green-dark)' }}>اللون</b>
                <div className="pill-row" style={{ marginTop: 6 }}>
                  {p.colors.map((c) => <button key={c} type="button" className={`pill ${color === c ? 'on' : ''}`} onClick={() => setColor(c)}>{c}</button>)}
                </div>
              </div>
            ) : null}
            {p.sizes?.length ? (
              <div style={{ marginTop: 12 }}>
                <b style={{ fontSize: '.88rem', color: 'var(--green-dark)' }}>المقاس</b>
                <div className="pill-row" style={{ marginTop: 6 }}>
                  {p.sizes.map((s) => <button key={s} type="button" className={`pill ${size === s ? 'on' : ''}`} onClick={() => setSize(s)}>{s}</button>)}
                </div>
              </div>
            ) : null}

            <div className="field" style={{ marginTop: 12 }}>
              <label>ملاحظات خاصة (اختياري)</label>
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: تصميم خاص، اسم للتطريز، درجة الطحن..." />
            </div>

            {!kgMode ? (
              <div className="between" style={{ marginTop: 4 }}>
                <b style={{ fontSize: '.88rem', color: 'var(--green-dark)' }}>الكمية</b>
                <div className="qty">
                  <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="تقليل">−</button>
                  <span>{qty}</span>
                  <button type="button" onClick={() => setQty(Math.min(Math.max(1, stock), qty + 1))} aria-label="زيادة">+</button>
                </div>
              </div>
            ) : null}

            <div className="price-box" style={{ marginTop: 14 }}>
              <span>الإجمالي</span>
              <b style={{ fontSize: '1.3rem' }}>{money(total)}</b>
            </div>

            <div className="stack" style={{ marginTop: 12 }}>
              <button type="button" className="btn block" onClick={addToCart} disabled={busy || stock <= 0}>{stock <= 0 ? 'غير متوفر حاليًا' : busy ? 'جاري الإضافة...' : 'أضف إلى السلة 🛒'}</button>
              <button type="button" className="btn outline block" onClick={toggleFav}>{fav ? '❤️ في المفضلة — إزالة' : '🤍 أضف إلى المفضلة'}</button>
            </div>
            <p className="muted" style={{ fontSize: '.78rem', marginBottom: 0, marginTop: 10 }}>🔒 الدفع عند الاستلام متاح، والدفع الإلكتروني عبر بوابة معتمدة قريبًا.</p>
          </div>
        </aside>
      </div>

      {data.similar?.length ? <ProductGrid title="منتجات مشابهة" items={data.similar} /> : null}
    </div>
  );
}

/* ============ Search ============ */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const sort = params.get('sort') || '';
  const discounted = params.get('discounted') === '1';
  const sina = params.get('sina') === '1';
  const [input, setInput] = useState(q);
  const [res, setRes] = useState(null);
  const [cats, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hist, setHist] = useState(() => JSON.parse(localStorage.getItem('jozour_search_hist') || '[]'));

  useEffect(() => { setInput(q); }, [q]);
  useEffect(() => { api('/categories', { auth: false }).then((d) => setCats(d.categories || [])).catch(() => {}); }, []);
  useEffect(() => {
    setLoading(true);
    const query = { q: q || undefined, sort: sort || undefined, discounted: discounted ? '1' : undefined, sina: sina ? '1' : undefined, limit: '30' };
    api(`/products${new URLSearchParams(Object.fromEntries(Object.entries(query).filter(([, v]) => v))).toString().replace(/^/, '?')}`, { auth: false })
      .then(setRes).catch(() => setRes({ items: [] })).finally(() => setLoading(false));
  }, [q, sort, discounted, sina]);

  const submit = (e) => {
    e.preventDefault();
    const term = input.trim();
    if (term.length >= 2) {
      const next = [term, ...hist.filter((h) => h !== term)].slice(0, 8);
      setHist(next); localStorage.setItem('jozour_search_hist', JSON.stringify(next));
    }
    const p = new URLSearchParams(params);
    if (term) p.set('q', term); else p.delete('q');
    setParams(p);
  };

  const matchedCats = useMemo(() => (q ? cats.filter((c) => c.name.includes(q) || (c.subcategories || []).some((s) => s.name.includes(q))) : cats), [cats, q]);

  return (
    <div className="container page">
      <h1 className="page-title">البحث في جذور</h1>
      <form className="searchbar" onSubmit={submit} style={{ maxWidth: 720, marginBottom: 18 }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="ابحث عن منتج، متجر، قسم، نوع..." aria-label="بحث" autoFocus />
        <button type="submit">بحث</button>
      </form>

      {!q && hist.length ? (
        <div style={{ marginBottom: 14 }}>
          <div className="between" style={{ marginBottom: 6 }}><b className="muted">آخر عمليات البحث</b><button type="button" className="btn ghost sm" onClick={() => { setHist([]); localStorage.removeItem('jozour_search_hist'); }}>مسح</button></div>
          <div className="pill-row">{hist.map((h) => <button key={h} type="button" className="pill" onClick={() => { const p = new URLSearchParams(params); p.set('q', h); setParams(p); }}>{h}</button>)}</div>
        </div>
      ) : null}

      {matchedCats.length && !res?.items?.length ? (
        <div style={{ marginBottom: 16 }}>
          <b className="muted">أقسام مقترحة</b>
          <div className="pill-row" style={{ marginTop: 6 }}>
            {matchedCats.slice(0, 6).map((c) => <Link key={c.id} className="pill" to={`/category/${c.slug}`}>{catIcon(c.slug)} {c.name}</Link>)}
          </div>
        </div>
      ) : null}

      <div className="pill-row" style={{ marginBottom: 16 }}>
        <button type="button" className={`pill ${!sort && !discounted && !sina ? 'on' : ''}`} onClick={() => setParams(q ? { q } : {})}>الكل</button>
        <button type="button" className={`pill ${discounted ? 'on' : ''}`} onClick={() => { const p = new URLSearchParams(params); discounted ? p.delete('discounted') : p.set('discounted', '1'); setParams(p); }}>عروض وخصومات</button>
        <button type="button" className={`pill ${sina ? 'on' : ''}`} onClick={() => { const p = new URLSearchParams(params); sina ? p.delete('sina') : p.set('sina', '1'); setParams(p); }}>منتجات سينا</button>
        {SORTS.slice(0, 4).map((s) => <button key={s.key} type="button" className={`pill ${sort === s.key ? 'on' : ''}`} onClick={() => { const p = new URLSearchParams(params); p.set('sort', s.key); setParams(p); }}>{s.label}</button>)}
      </div>

      {loading ? <Loader /> : res?.items?.length ? (
        <>
          <p className="muted">عدد النتائج: {res.total ?? res.items.length}</p>
          <div className="grid g4">{res.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        </>
      ) : <Empty icon="🔎" title="لا توجد نتائج مطابقة" text="جرّب كلمات أقل أو تحقق من الإملاء، أو تصفح الأقسام." />}
    </div>
  );
}

/* ============ Store page ============ */
export function StorePage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api(`/stores/${id}`, { auth: false }).then(setData).catch((e) => setErr(e.message));
  }, [id]);
  if (err) return <div className="container page"><Empty icon="🏪" title="المتجر غير متاح" text={err} /></div>;
  if (!data) return <Loader />;
  const s = data.store;
  return (
    <div className="container page">
      <div className="card" style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap', marginBottom: 18 }}>
        <img src={s.logo_url || '/images/placeholder.svg'} alt={s.name} style={{ width: 110, height: 110, borderRadius: 24, objectFit: 'cover', background: 'var(--beige)' }} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 className="page-title" style={{ marginBottom: 2 }}>{s.name}</h1>
          <div className="muted">{s.category_name} • {s.governorate} - {s.city}</div>
          {s.description ? <p style={{ margin: '8px 0' }}>{s.description}</p> : null}
          <div className="row">
            <Stars value={s.rating_avg} count={s.rating_count} />
            <span className="muted">• {data.total} منتج</span>
            {s.phone ? <span className="muted">• 📞 {s.phone}</span> : null}
          </div>
        </div>
        {s.contact_whatsapp ? <a className="btn gold" href={`https://wa.me/${String(s.contact_whatsapp).replace(/\D/g, '')}`} target="_blank" rel="noreferrer">💬 تواصل مع الحرفي / التاجر</a> : null}
      </div>
      <ProductGrid title="منتجات المتجر" items={data.products} />
    </div>
  );
}

/* ============ Favorites ============ */
export function FavoritesPage() {
  const [res, setRes] = useState(null);
  useEffect(() => { api('/customer/favorites').then(setRes).catch(() => setRes({ items: [] })); }, []);
  if (!res) return <Loader />;
  return (
    <div className="container page">
      <h1 className="page-title">المفضلة ❤️</h1>
      <p className="muted">المنتجات التي حفظتها للرجوع إليها لاحقًا.</p>
      <ProductGrid items={res.items} empty="لم تضف أي منتج إلى المفضلة بعد" />
    </div>
  );
}
