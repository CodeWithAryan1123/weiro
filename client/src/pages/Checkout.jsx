import CheckoutAddressForm from '../components/CheckoutAddressForm';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createPaymentOrder, getCart, placeOrder, recoverCheckout, getCheckoutQuote, verifyPayment } from '../services/cartApi';
import { getOrder } from '../services/customerApi';
import { getAddresses } from '../services/addressApi';
import { useAuth } from '../context/AuthContext';
import styles from './Checkout.module.css';
import { formatCurrency } from '../utils/currency';
import SiteHeader from '../components/SiteHeader';
import { useDocumentMeta } from '../utils/useDocumentMeta';

const checkoutUrl = (id) => `/checkout?order=${encodeURIComponent(id)}`;
const attemptStorageKey = (userId) => `weiro-checkout-attempt:${userId}`;

function readAttempt(userId) {
  try { return JSON.parse(window.sessionStorage.getItem(attemptStorageKey(userId))); } catch { return null; }
}

function storeAttempt(userId, attempt) {
  try {
    if (attempt) window.sessionStorage.setItem(attemptStorageKey(userId), JSON.stringify(attempt));
    else window.sessionStorage.removeItem(attemptStorageKey(userId));
  } catch { /* The signed-in orders page still provides recovery when storage is disabled. */ }
}

let razorpayScript;
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (razorpayScript) return razorpayScript;
  razorpayScript = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error('Unable to load Razorpay checkout. You can resume this order later.'));
    };
    const timeout = window.setTimeout(fail, 15000);
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail();
    };
    script.onerror = fail;
    document.body.appendChild(script);
  }).catch((error) => {
    razorpayScript = null;
    throw error;
  });
  return razorpayScript;
}

export default function Checkout() {
  useDocumentMeta('Checkout | WEIRO Silver Jewellery', 'Complete your WEIRO order securely.');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const resumeId = params.get('order');
  const [step, setStep] = useState(1);
  const stepHeading = useRef(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) stepHeading.current?.focus();
    previousStep.current = step;
  }, [step]);
  const [cart, setCart] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState({ addressId: '', shippingMethod: 'STANDARD', paymentMethod: 'card', couponCode: '' });
  const [appliedCode, setAppliedCode] = useState('');
  const [review, setReview] = useState(null);
  const [revision, setRevision] = useState(0);
  const reviewKey = JSON.stringify([user?.id, form.addressId, form.shippingMethod, appliedCode, revision]);
  const quote = review?.key === reviewKey ? review.quote : null;
  const quoteError = review?.key === reviewKey ? review.error : '';
  useEffect(() => {
    if (!user || resumeId || !cart?.items.length) return;
    let active = true;
    getCheckoutQuote({ shippingMethod: form.shippingMethod, couponCode: appliedCode })
      .then((result) => { if (active) setReview({ key: reviewKey, quote: result }); })
      .catch((err) => { if (active) setReview({ key: reviewKey, error: err.message }); });
    return () => { active = false; };
  }, [user, cart, resumeId, step, form.shippingMethod, appliedCode, reviewKey]);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(null);
  const [paymentPending, setPaymentPending] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [savedOrder, setSavedOrder] = useState(null);
  const [, refreshDeadline] = useState(null);
  const attemptRef = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadCheckout() {
      try {
        if (resumeId) {
          const order = await getOrder(resumeId);
          if (active) setSavedOrder(order);
          return;
        }
        const attempt = readAttempt(user.id);
        attemptRef.current = attempt;
        if (attempt?.key) {
          const { orderId } = await recoverCheckout(attempt.key);
          if (!active) return;
          if (orderId) {
            navigate(checkoutUrl(orderId), { replace: true });
            storeAttempt(user.id, null);
            return;
          }
        }
        // This protected request refreshes an expired session before reading the cart.
        const list = await getAddresses();
        if (!active) return;
        setAddresses(list);
        const currentCart = await getCart();
        if (!active) return;
        setCart(currentCart);
        setForm((previous) => ({
          ...previous,
          addressId: (list.find((address) => address.isDefault) || list[0])?.id || '',
          shippingMethod: currentCart.shippingMethod,
        }));
     } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }
    loadCheckout();
    return () => { active = false; };
  }, [navigate, resumeId, user]);
  useEffect(() => {
    if (!savedOrder?.paymentExpiresAt) return;
    const delay = new Date(savedOrder.paymentExpiresAt).getTime() - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => refreshDeadline(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [savedOrder]);
  const confirmed = complete || (savedOrder?.id === resumeId && savedOrder.payment?.status === 'PAID' ? savedOrder : null);
  if (confirmed) return <main className={styles.complete}><Check size={26} /><p className={styles.eyebrow}>Order confirmed</p><h1>Thank you for your order.</h1><p>Your order number is {confirmed.orderNumber}.</p><Link to="/shop">Continue shopping</Link></main>;
  if (paymentPending) return <main className={styles.complete}><h1>Payment confirmation pending</h1><p>Check your order status before trying to pay again.</p><Link to="/account?tab=orders">View your orders</Link></main>;
  const changeShipping = (shippingMethod) => setForm({ ...form, shippingMethod });
  const next = () => {
    if (step === 2) setReview(null);
    setStep(Math.min(3, step + 1));
  };
  const back = () => setStep(Math.max(1, step - 1));
  const applyCoupon = () => {
    setAppliedCode(form.couponCode.trim().toUpperCase());
    setRevision((value) => value + 1);
  };
  const submit = async () => {
    try {
      setError('');
      setProcessing(true);
      let order = resumeId ? savedOrder : null;
      if (!order) {
        if (!quote || form.couponCode.trim().toUpperCase() !== appliedCode) throw new Error('Review the current quote before paying.');
        const orderPayload = { ...form, couponCode: appliedCode || undefined, quoteId: quote.quoteId };
        const payload = JSON.stringify(orderPayload);
        let attempt = attemptRef.current;
        if (attempt && attempt.payload !== payload) {
          const { orderId } = await recoverCheckout(attempt.key);
          if (!mounted.current) return;
          if (orderId) {
            navigate(checkoutUrl(orderId), { replace: true });
            storeAttempt(user.id, null);
            setProcessing(false);
            return;
          }
          attempt = null;
        }
        attempt ||= { key: crypto.randomUUID(), payload };
        attemptRef.current = attempt;
        storeAttempt(user.id, attempt);
        order = await placeOrder(orderPayload, attempt.key);
        if (!mounted.current) return;
        setSavedOrder(order);
        navigate(checkoutUrl(order.id), { replace: true });
        storeAttempt(user.id, null);
      }
      const Razorpay = await loadRazorpay();
      if (!mounted.current) return;
      const paymentOrder = await createPaymentOrder(order.id);
      if (!mounted.current) return;
      if (paymentOrder.amount !== order.totalCents || paymentOrder.currency !== 'INR') throw new Error('Payment amount differs from the reviewed order.');
      const razorpay = new Razorpay({
        key: paymentOrder.keyId,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        name: 'WEIRO',
        description: 'Silver jewellery order',
        order_id: paymentOrder.orderId,
        prefill: { name: `${user.firstName} ${user.lastName}`, email: user.email },
        theme: { color: '#252522' },
        handler: async (result) => {
          try {
            const verified = await verifyPayment({ internalOrderId: order.id, razorpayOrderId: result.razorpay_order_id, razorpayPaymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
            if (verified.status === 'PAID') setComplete(order);
            else if (['AUTHORIZED', 'PENDING'].includes(verified.status)) setPaymentPending(true);
            else setError('Payment was not confirmed. Check the order status in your account.');
          } catch (verificationError) { setError(verificationError.message); } finally { setProcessing(false); }
        },
        modal: { ondismiss: () => { setError('Payment window closed. You can resume this order.'); setProcessing(false); } },
      });
      razorpay.on('payment.failed', (failure) => { setError(failure.error?.description || 'Payment failed. Please retry.'); setProcessing(false); });
      razorpay.open();
     } catch (requestError) {
      setError(requestError.message);
      if (!resumeId && [400, 409].includes(requestError.status)) setRevision((value) => value + 1);
      setProcessing(false);
    }
  };
  if (resumeId) {
    if (savedOrder?.id !== resumeId) return <main className={styles.page}><SiteHeader />{error ? <p role="alert">{error}</p> : <p>Loading your order…</p>}</main>;
    return <SavedCheckout order={savedOrder} error={error} processing={processing} onPay={submit} />;
  }
  if (!cart) return <main className={styles.page}>{error ? <p role="alert">{error}</p> : <p>Preparing checkout...</p>}</main>;
  if (!cart.items.length) return <main className={styles.page}><SiteHeader /><section className={styles.panel}><h1>Your bag is empty</h1><Link to="/account?tab=orders">Find an unpaid order</Link> · <Link to="/shop">Continue shopping</Link></section></main>;
  const selectedAddress = addresses.find((a) => a.id === form.addressId);
  return <main className={styles.page}><SiteHeader /><div className={styles.layout}><section><div className={styles.steps}>{['Delivery', 'Shipping', 'Review'].map((label, index) => <span className={step >= index + 1 ? styles.current : ''} aria-current={step === index + 1 ? 'step' : undefined} key={label}>{index + 1} {label}</span>)}</div>{processing && <div className={styles.processing}><div className={styles.spinner} /><h1>Secure payment</h1><p>Opening Razorpay checkout…</p></div>}{!processing && step === 1 && <div className={styles.panel}><p className={styles.eyebrow}>Step 1</p><h1 tabIndex={-1} ref={stepHeading}>Delivery address</h1><p>{user.email}</p>{addresses.length === 0 ? <CheckoutAddressForm user={user} onSaved={address => { setAddresses([address]); setForm(current => ({ ...current, addressId: address.id })); }} /> : <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem' }}>{addresses.map((addr) => (<label key={addr.id} className={styles.choice} style={{ cursor: 'pointer', textAlign: 'left' }}><input type="radio" name="checkoutAddress" value={addr.id} checked={form.addressId === addr.id} onChange={() => setForm({ ...form, addressId: addr.id })} /><div><strong>{addr.firstName} {addr.lastName}</strong> {addr.label && <span style={{ opacity: 0.7 }}>({addr.label})</span>}<div>{addr.line1}{addr.line2 ? `, ${addr.line2}` : ''}</div><div>{addr.city}{addr.state ? `, ${addr.state}` : ''} - {addr.postalCode}, {addr.country}</div>{addr.phone && <div style={{ fontSize: '0.85em', opacity: 0.8 }}>Phone: {addr.phone}</div>}</div></label>))}</div>}<p className={styles.hint}>Manage or add addresses anytime in your <Link to="/account?tab=addresses">Account</Link>.</p><div style={{ display: 'flex', gap: '0.75rem' }}><Link className={styles.back} to="/cart">Back to bag</Link><button className={styles.next} disabled={!form.addressId} onClick={next}>Continue <ArrowRight size={15} /></button></div></div>}{!processing && step === 2 && <div className={styles.panel}><p className={styles.eyebrow}>Step 2</p><h1 tabIndex={-1} ref={stepHeading}>Choose shipping</h1><label className={styles.choice}><input type="radio" checked={form.shippingMethod === 'STANDARD'} onChange={() => changeShipping('STANDARD')} /> Standard delivery <strong>{formatCurrency(((quote?.shippingOptions || cart.shippingOptions)?.STANDARD || 0) / 100)}</strong></label><label className={styles.choice}><input type="radio" checked={form.shippingMethod === 'EXPRESS'} onChange={() => changeShipping('EXPRESS')} /> Express delivery <strong>{formatCurrency(((quote?.shippingOptions || cart.shippingOptions)?.EXPRESS || 0) / 100)}</strong></label>{error && <p className={styles.error}>{error}</p>}<div style={{ display: 'flex', gap: '0.75rem' }}><button className={styles.back} onClick={back}>Back</button><button className={styles.next} onClick={next}>Continue <ArrowRight size={15} /></button></div></div>}{!processing && step === 3 && <div className={styles.panel}><p className={styles.eyebrow}>Step 3</p><h1 tabIndex={-1} ref={stepHeading}>Review & pay</h1><p>Payment is handled by Razorpay.</p>{selectedAddress && <div style={{ marginBottom: '1rem', padding: '0.75rem', border: '1px solid var(--color-line, #e5e3df)' }}><strong>Shipping to:</strong> {selectedAddress.firstName} {selectedAddress.lastName}, {selectedAddress.line1}, {selectedAddress.city} - {selectedAddress.postalCode}</div>}<div style={{ marginBottom: '1rem' }}><label htmlFor="checkout-coupon" style={{ fontSize: '0.85rem', display: 'block', marginBottom: '0.4rem' }}>Coupon code</label><div style={{ display: 'flex', gap: '0.5rem' }}><input id="checkout-coupon" aria-describedby={quoteError && appliedCode ? 'checkout-quote-error' : undefined} placeholder="Enter code" value={form.couponCode} onChange={(e) => { setForm({ ...form, couponCode: e.target.value }); setAppliedCode(''); setError(''); }} style={{ flex: 1 }} /><button type="button" onClick={applyCoupon} style={{ padding: '0.5rem 1rem', background: '#252522', color: '#fff', border: 'none', cursor: 'pointer', fontSize: '0.8rem' }}>Apply</button></div>{quote?.couponCode && <p>Applied {quote.couponCode}</p>}{quoteError && <p id="checkout-quote-error" role="alert">{quoteError}</p>}</div><p>Review the items, discount and delivery charge before paying.</p>{error && <p className={styles.error}>{error}</p>}<div style={{ display: 'flex', gap: '0.75rem' }}><button className={styles.back} onClick={back}>Back</button><button className={styles.next} disabled={!quote || form.couponCode.trim().toUpperCase() !== appliedCode} onClick={submit}>Pay securely <ArrowRight size={15} /></button></div></div>}</section><aside className={styles.summary}><p className={styles.eyebrow}>Order summary</p>
    {quote ? <QuoteSummary quote={quote} /> :
      <p>{quoteError ? 'A valid quote is required to pay.' : 'Calculating your total…'}</p>}
    </aside></div></main>;
}

function QuoteSummary({ quote }) {
  return <>
    {quote.items.map((item) => <div className={styles.line} key={item.variantId}><span>{item.productName} × {item.quantity}</span><strong>{formatCurrency(item.lineTotalCents / 100)}</strong></div>)}
    <hr />
    <div className={styles.line}><span>Subtotal</span><strong>{formatCurrency(quote.subtotalCents / 100)}</strong></div>
    {quote.couponCode && <div className={styles.line}><span>Discount ({quote.couponCode})</span><strong>−{formatCurrency(quote.discountCents / 100)}</strong></div>}
    <div className={styles.line}><span>Shipping</span><strong>{formatCurrency(quote.shippingCents / 100)}</strong></div>
    <div className={styles.total}><span>Total</span><strong>{formatCurrency(quote.totalCents / 100)}</strong></div>
  </>;
}

function SavedCheckout({ order, error, processing, onPay }) {
  const expired = order.status === 'EXPIRED' || (order.status === 'PENDING' && order.paymentExpiresAt && new Date(order.paymentExpiresAt).getTime() <= Date.now());
  const authorized = order.payment?.status === 'AUTHORIZED';
  const underReview = order.payment?.requiresReview;
  const canPay = !expired && !underReview && order.status === 'PENDING' && ['RESERVED', 'RELEASED'].includes(order.inventoryStatus) && ['PENDING', 'FAILED'].includes(order.payment?.status);
  return <main className={styles.page}>
    <SiteHeader />
    <div className={styles.layout}>
      <section className={styles.panel}>
        <p className={styles.eyebrow}>{order.orderNumber}</p>
        <h1>{underReview ? 'Payment under review' : expired ? 'Checkout expired' : canPay ? 'Resume checkout' : authorized ? 'Payment confirmation pending' : 'Order unavailable for payment'}</h1>
        {expired && !underReview && <p>Start a new checkout to check current stock and offers.</p>}
        {canPay && order.paymentExpiresAt && <p>Stock and any coupon are held until {new Date(order.paymentExpiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {canPay && <button type="button" className={styles.next} onClick={onPay} disabled={processing}>{processing ? 'Opening checkout…' : 'Continue to payment'}</button>}
        <p><Link to="/account?tab=orders">View your orders</Link>{expired && !underReview && <> · <Link to="/shop">Continue shopping</Link></>}</p>
      </section>
      <aside className={styles.summary}>
        <p className={styles.eyebrow}>Order summary</p>
        {order.items.map((item) => <div className={styles.line} key={item.id}><span>{item.productName} × {item.quantity}</span><strong>{formatCurrency(item.unitPriceCents * item.quantity / 100)}</strong></div>)}
        <hr />
        <div className={styles.line}><span>Subtotal</span><strong>{formatCurrency(order.subtotalCents / 100)}</strong></div>
        {order.discountCents > 0 && <div className={styles.line}><span>Discount</span><strong>−{formatCurrency(order.discountCents / 100)}</strong></div>}
        <div className={styles.line}><span>Shipping</span><strong>{formatCurrency(order.shippingCents / 100)}</strong></div>
        <div className={styles.total}><span>Total</span><strong>{formatCurrency(order.totalCents / 100)}</strong></div>
      </aside>
    </div>
  </main>;
}
