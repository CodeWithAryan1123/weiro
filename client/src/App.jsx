import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import RequireSession from './components/RequireSession';

const Home = lazy(() => import('./pages/Home'));
const About = lazy(() => import('./pages/About'));
const Shop = lazy(() => import('./pages/Shop'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const Auth = lazy(() => import('./pages/Auth'));
const Account = lazy(() => import('./pages/Account'));
const PasswordRecovery = lazy(() => import('./pages/PasswordRecovery'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const Admin = lazy(() => import('./pages/Admin'));
const ClientCare = lazy(() => import('./pages/ClientCare'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageLoader() {
  return <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', color: 'var(--muted, #999)', fontSize: '13px', letterSpacing: '.1em', textTransform: 'uppercase' }}>Loading…</div>;
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about-us" element={<About />} />
        <Route path="/care" element={<ClientCare />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/category/:category" element={<Shop />} />
        <Route path="/collections/:collection" element={<Shop />} />
        <Route path="/best-sellers" element={<Shop />} />
        <Route path="/new-arrivals" element={<Shop />} />
        <Route path="/featured" element={<Shop />} />
        <Route path="/product/:id" element={<ProductDetail />} />
        <Route path="/login" element={<Auth key="login" />} />
        <Route path="/admin/login" element={<Navigate to="/login" replace />} />
        <Route path="/register" element={<Auth key="register" />} />
        <Route path="/account" element={<RequireSession><Account /></RequireSession>} />
        <Route path="/verify-email" element={<PasswordRecovery key="verify" />} />
        <Route path="/forgot-password" element={<PasswordRecovery />} />
        <Route path="/reset-password" element={<PasswordRecovery key="reset" />} />
        <Route path="/cart" element={<RequireSession allowGuest><Cart /></RequireSession>} />
        <Route path="/checkout" element={<RequireSession><Checkout /></RequireSession>} />
        <Route path="/admin" element={<RequireSession><Admin /></RequireSession>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
