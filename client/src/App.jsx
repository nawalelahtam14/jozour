import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { CartProvider, Footer, Header, Loader, ToastProvider, Empty, Logo } from './ui.jsx';
import { Home, CategoryPage, ProductPage, SearchPage, StorePage, FavoritesPage, Onboarding, Splash } from './pages/Shop.jsx';
import { CartPage, CheckoutPage } from './pages/CartCheckout.jsx';
import { OrdersPage, OrderDetailPage, ProfilePage, NotificationsPage, SupportPage } from './pages/Account.jsx';
import { LoginPage, RegisterPage, MerchantRegisterPage, ForgotPasswordPage } from './pages/Auth.jsx';
import MerchantApp from './pages/Merchant.jsx';
import AdminApp from './pages/Admin.jsx';
import DeliveryApp from './pages/Delivery.jsx';

function RequireAuth({ roles, children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <div style={{ padding: 60 }}><Loader /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container page">
        <Empty icon="🔒" title="هذه الصفحة غير متاحة لحسابك" text="سجّل الدخول بالحساب المناسب للوصول إلى هذه اللوحة." />
      </div>
    );
  }
  return children;
}

function CustomerShell({ children }) {
  return (
    <>
      <Header />
      <main>{children}</main>
      <Footer />
    </>
  );
}

function RolesShell({ children }) {
  return (
    <>
      <Header />
      <main className="container page">{children}</main>
    </>
  );
}

export default function App() {
  const [phase, setPhase] = useState('splash'); // splash | onboard | app
  useEffect(() => {
    const done = localStorage.getItem('jozour_onboarded');
    if (done) { setPhase('app'); return; }
    const t = setTimeout(() => setPhase('onboard'), 1300);
    return () => clearTimeout(t);
  }, []);

  if (phase === 'splash') return <Splash />;
  if (phase === 'onboard') {
    return (
      <Onboarding onFinish={() => { localStorage.setItem('jozour_onboarded', '1'); setPhase('app'); }} />
    );
  }

  return (
    <ToastProvider>
      <CartProvider>
        <Routes>
          {/* Auth (no header) */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/merchant/register" element={<MerchantRegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />

          {/* Customer */}
          <Route path="/" element={<CustomerShell><Home /></CustomerShell>} />
          <Route path="/category/:slug" element={<CustomerShell><CategoryPage /></CustomerShell>} />
          <Route path="/product/:id" element={<CustomerShell><ProductPage /></CustomerShell>} />
          <Route path="/search" element={<CustomerShell><SearchPage /></CustomerShell>} />
          <Route path="/store/:id" element={<CustomerShell><StorePage /></CustomerShell>} />
          <Route path="/cart" element={<CustomerShell><CartPage /></CustomerShell>} />
          <Route path="/checkout" element={<RequireAuth><CustomerShell><CheckoutPage /></CustomerShell></RequireAuth>} />
          <Route path="/orders" element={<RequireAuth><CustomerShell><OrdersPage /></CustomerShell></RequireAuth>} />
          <Route path="/orders/:id" element={<RequireAuth><CustomerShell><OrderDetailPage /></CustomerShell></RequireAuth>} />
          <Route path="/favorites" element={<RequireAuth><CustomerShell><FavoritesPage /></CustomerShell></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><CustomerShell><ProfilePage /></CustomerShell></RequireAuth>} />
          <Route path="/notifications" element={<RequireAuth><RolesShell><NotificationsPage /></RolesShell></RequireAuth>} />
          <Route path="/support" element={<CustomerShell><SupportPage /></CustomerShell>} />

          {/* Panels */}
          <Route path="/merchant/*" element={<RequireAuth roles={['merchant']}><RolesShell><MerchantApp /></RolesShell></RequireAuth>} />
          <Route path="/admin/*" element={<RequireAuth roles={['admin']}><RolesShell><AdminApp /></RolesShell></RequireAuth>} />
          <Route path="/delivery/*" element={<RequireAuth roles={['delivery']}><RolesShell><DeliveryApp /></RolesShell></RequireAuth>} />

          <Route path="*" element={<CustomerShell><div className="container page"><Empty icon="🧭" title="الصفحة غير موجودة" text="ربما تغيّر الرابط أو تم حذف الصفحة." action={<a className="btn" href="/" style={{ marginTop: 12 }}>العودة للرئيسية</a>} /></div></CustomerShell>} />
        </Routes>
      </CartProvider>
    </ToastProvider>
  );
}

export { Logo };
