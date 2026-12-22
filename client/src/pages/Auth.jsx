import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Field, ImageUploader, Logo, useToast } from '../ui.jsx';

function homeFor(role) {
  if (role === 'admin') return '/admin';
  if (role === 'merchant') return '/merchant';
  if (role === 'delivery') return '/delivery';
  return '/';
}

export function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const toast = useToast();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [reset, setReset] = useState({ email: '', code: '', password: '', sent: null });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const user = await login(form.identifier, form.password);
      toast(`أهلًا بك ${user.name}`);
      nav(params.get('next') || homeFor(user.role), { replace: true });
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };
  const sendCode = async () => {
    try {
      const r = await api('/auth/forgot-password', { method: 'POST', body: { email: reset.email }, auth: false });
      setReset((x) => ({ ...x, sent: r }));
      toast(r.dev_code ? `رمز الاستعادة للتجربة: ${r.dev_code}` : r.message);
    } catch (err) { toast(err.message, 'error'); }
  };
  const doReset = async () => {
    try {
      await api('/auth/reset-password', { method: 'POST', body: { email: reset.email, code: reset.code, password: reset.password }, auth: false });
      toast('تم تعيين كلمة المرور الجديدة، يمكنك تسجيل الدخول الآن');
      setShowReset(false);
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <div className="auth-page">
      <div className="auth-card card pad">
        <div className="center"><Logo small /></div>
        <h1 className="center">تسجيل الدخول</h1>
        <p className="center muted">أهلًا بعودتك إلى جذور — من قلب سينا.. لكل مصر</p>
        <form onSubmit={submit}>
          <Field label="البريد الإلكتروني أو رقم الهاتف"><input value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} required autoComplete="username" /></Field>
          <Field label="كلمة المرور"><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required autoComplete="current-password" /></Field>
          <div className="row between" style={{ marginBottom: 14 }}>
            <button type="button" className="link-btn" onClick={() => setShowReset(!showReset)}>نسيت كلمة المرور؟</button>
            <Link className="link" to="/merchant-register">تسجيل كتاجر</Link>
          </div>
          <button className="btn btn-primary block" disabled={busy}>{busy ? 'جاري الدخول...' : 'دخول'}</button>
        </form>
        {showReset && (
          <div className="reset-box">
            <h4>استعادة كلمة المرور</h4>
            <Field label="البريد الإلكتروني"><input value={reset.email} onChange={(e) => setReset({ ...reset, email: e.target.value })} /></Field>
            {!reset.sent && <button className="btn btn-outline btn-sm" onClick={sendCode}>إرسال رمز الاستعادة</button>}
            {reset.sent && (
              <>
                {reset.sent.dev_code && <div className="warn-text">لم يتم ربط بريد/رسائل بعد — رمز التجربة: {reset.sent.dev_code}</div>}
                <Field label="رمز الاستعادة"><input value={reset.code} onChange={(e) => setReset({ ...reset, code: e.target.value })} /></Field>
                <Field label="كلمة المرور الجديدة"><input type="password" value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} /></Field>
                <button className="btn btn-primary btn-sm" onClick={doReset}>تعيين كلمة المرور</button>
              </>
            )}
          </div>
        )}
        <p className="center muted small" style={{ marginTop: 16 }}>
          ليس لديك حساب؟ <Link className="link" to="/register">إنشاء حساب عميل</Link>
        </p>
        <div className="demo-box">
          <strong>حسابات تجريبية للتطوير:</strong>
          <div>عميل: ahmed@jozour.com / Customer@2025</div>
          <div>تاجر: attara@jozour.com / Merchant@2025</div>
          <div>مندوب: mandoub@jozour.com / Delivery@2025</div>
          <div>إدارة: admin@jozour.com / Admin@2025</div>
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', phone: '', email: '', password: '', confirm: '', governorate: '', city: '', address: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) return toast('كلمتا المرور غير متطابقتين', 'error');
    setBusy(true);
    try {
      await register(form);
      toast('تم إنشاء حسابك بنجاح 🌿');
      nav('/', { replace: true });
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="auth-page">
      <div className="auth-card card pad">
        <div className="center"><Logo small /></div>
        <h1 className="center">إنشاء حساب جديد</h1>
        <form onSubmit={submit}>
          <Field label="الاسم الكامل"><input value={form.name} onChange={set('name')} required /></Field>
          <div className="grid-2">
            <Field label="رقم الهاتف"><input value={form.phone} onChange={set('phone')} required inputMode="tel" /></Field>
            <Field label="البريد الإلكتروني"><input type="email" value={form.email} onChange={set('email')} /></Field>
          </div>
          <div className="grid-2">
            <Field label="كلمة المرور"><input type="password" value={form.password} onChange={set('password')} minLength={6} required /></Field>
            <Field label="تأكيد كلمة المرور"><input type="password" value={form.confirm} onChange={set('confirm')} minLength={6} required /></Field>
          </div>
          <div className="grid-2">
            <Field label="المحافظة"><input value={form.governorate} onChange={set('governorate')} placeholder="مثال: شمال سيناء" /></Field>
            <Field label="المدينة"><input value={form.city} onChange={set('city')} placeholder="مثال: العريش" /></Field>
          </div>
          <Field label="العنوان"><input value={form.address} onChange={set('address')} /></Field>
          <button className="btn btn-primary block" disabled={busy}>{busy ? 'جاري الإنشاء...' : 'إنشاء الحساب'}</button>
        </form>
        <p className="center muted small" style={{ marginTop: 14 }}>
          لديك متجر؟ <Link className="link" to="/merchant-register">سجّل كتاجر</Link> • لديك حساب؟ <Link className="link" to="/login">تسجيل الدخول</Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() { return <LoginPage />; }

export function MerchantRegisterPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [cats, setCats] = useState([]);
  const [form, setForm] = useState({ name: '', phone: '', email: '', password: '', store_name: '', description: '', main_category_id: '', contact_phone: '', address: '', governorate: '', city: '', activity_proof: '' });
  const [logo, setLogo] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/categories', { auth: false }).then((r) => setCats(r.categories)).catch(() => {}); }, []);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/auth/merchant-register', { method: 'POST', auth: false, body: { ...form, logo_url: logo[0] || null } });
      toast('تم إرسال طلب انضمام متجرك، سيتم مراجعته من الإدارة');
      nav('/login', { replace: true });
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="auth-page">
      <div className="auth-card card pad wide">
        <div className="center"><Logo small /></div>
        <h1 className="center">انضم كتاجر في جذور</h1>
        <p className="center muted">أنشئ متجرك واعرض منتجاتك السيناوية والأصيلة، وسيظهر متجرك للعملاء بعد موافقة الإدارة.</p>
        <form onSubmit={submit}>
          <h3>بيانات الحساب</h3>
          <div className="grid-2">
            <Field label="الاسم الكامل"><input value={form.name} onChange={set('name')} required /></Field>
            <Field label="رقم الهاتف"><input value={form.phone} onChange={set('phone')} required /></Field>
            <Field label="البريد الإلكتروني"><input type="email" value={form.email} onChange={set('email')} /></Field>
            <Field label="كلمة المرور"><input type="password" value={form.password} onChange={set('password')} minLength={6} required /></Field>
          </div>
          <h3>بيانات المتجر</h3>
          <div className="grid-2">
            <Field label="اسم المتجر"><input value={form.store_name} onChange={set('store_name')} required /></Field>
            <Field label="القسم الرئيسي">
              <select value={form.main_category_id} onChange={set('main_category_id')}>
                <option value="">اختر القسم</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="وصف المتجر"><textarea rows={3} value={form.description} onChange={set('description')} /></Field>
          <Field label="شعار المتجر (اختياري)">
            <ImageUploader value={logo} onChange={setLogo} multiple={false} />
          </Field>
          <div className="grid-3">
            <Field label="هاتف التواصل"><input value={form.contact_phone} onChange={set('contact_phone')} /></Field>
            <Field label="المحافظة"><input value={form.governorate} onChange={set('governorate')} /></Field>
            <Field label="المدينة"><input value={form.city} onChange={set('city')} /></Field>
          </div>
          <Field label="عنوان المحل"><input value={form.address} onChange={set('address')} /></Field>
          <Field label="بيانات إثبات النشاط" hint="رقم السجل التجاري أو البطاقة الضريبية أو وصف يوضح النشاط">
            <textarea rows={2} value={form.activity_proof} onChange={set('activity_proof')} />
          </Field>
          <button className="btn btn-primary block" disabled={busy}>{busy ? 'جاري الإرسال...' : 'إرسال طلب الانضمام'}</button>
        </form>
        <p className="center muted small" style={{ marginTop: 14 }}>لديك حساب؟ <Link className="link" to="/login">تسجيل الدخول</Link></p>
      </div>
    </div>
  );
}
