import GoogleSignIn from '../components/GoogleSignIn';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronDown, Heart, LayoutGrid, LogOut, MapPin, Package, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import styles from './Account.module.css';
import { cancelOrder, getOrders, getWishlist, requestReturn, toggleWishlist } from '../services/customerApi';
import { createAddress, deleteAddress, editAddress, getAddresses } from '../services/addressApi';
import { changePassword } from '../services/authApi';
import { formatCurrency } from '../utils/currency';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';

const sections = {
  overview: { title: 'Overview', icon: LayoutGrid },
  orders: { title: 'Orders', icon: Package },
  addresses: { title: 'Addresses', icon: MapPin },
  wishlist: { title: 'Wishlist', icon: Heart },
  profile: { title: 'Profile', icon: UserRound },
};
const statusLabel = status => ({ PENDING: 'Awaiting payment', PAID: 'Payment received', PROCESSING: 'Preparing your order', SHIPPED: 'Shipped', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', EXPIRED: 'Expired' }[status] || status?.toLowerCase().replaceAll('_', ' '));
const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });

function EmptyState({ icon: Icon, title, children }) {
  return <div className={styles.empty}><Icon size={25} aria-hidden="true" /><h3>{title}</h3>{children}</div>;
}

function blankAddress(user) {
  return { label: '', firstName: user?.firstName || '', lastName: user?.lastName || '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'India', phone: '', isDefault: false };
}

function ShippingDetails({ address }) {
  return <p>{address.firstName} {address.lastName}<br />{[address.line1, address.line2, address.city, address.state, address.postalCode, address.country].filter(Boolean).join(', ')}</p>;
}

function ShipmentDetails({ shipment }) {
  const [feedback, setFeedback] = useState('');
  const copyTrackingNumber = async () => {
    try {
      await navigator.clipboard.writeText(shipment.trackingCode);
      setFeedback('Tracking number copied.');
    } catch {
      setFeedback('Select and copy the tracking number above.');
    }
  };
  return <div>
    <h3>Shipment</h3>
    <p>{[statusLabel(shipment.status), shipment.carrier].filter(Boolean).join(' · ')}
      {shipment.trackingCode && <><br />Tracking number {shipment.trackingCode}</>}
    </p>
    {shipment.trackingCode && <button type="button" className={styles.secondary} onClick={copyTrackingNumber}>Copy tracking number</button>}
    {feedback && <p role="status">{feedback}</p>}
  </div>;
}

export default function Account() {
  useDocumentMeta('My Account | WEIRO Silver Jewellery', 'Manage your WEIRO orders, wishlist, saved addresses, and profile.');
  const { user, saveProfile, signOut } = useAuth();
  const userId = user.id;
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') || 'overview';
  const tab = Object.hasOwn(sections, requestedTab) ? requestedTab : 'overview';
  const setTab = value => setSearchParams(previous => {
    const next = new URLSearchParams(previous);
    next.set('tab', value);
    return next;
  });
  const [orders, setOrders] = useState([]);
  const [pendingOrder, setPendingOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailures, setLoadFailures] = useState([]);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [wishlist, setWishlist] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressForm, setAddressForm] = useState(() => blankAddress(user));
  const [editingAddress, setEditingAddress] = useState(null);
  const [profileForm, setProfileForm] = useState(() => ({ firstName: user.firstName, lastName: user.lastName, phone: user.phone || '' }));
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnMessage, setReturnMessage] = useState('');
  const [error, setError] = useState('');
  const [removingAddress, setRemovingAddress] = useState(null);
  const [removingWishlist, setRemovingWishlist] = useState(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.allSettled([getOrders(), getWishlist(), getAddresses()]).then(([ordersResult, wishlistResult, addressesResult]) => {
      if (!active) return;
      if (ordersResult.status === 'fulfilled') setOrders(ordersResult.value);
      if (wishlistResult.status === 'fulfilled') setWishlist(wishlistResult.value.items || []);
      if (addressesResult.status === 'fulfilled') setAddresses(addressesResult.value);
      setLoadFailures([['orders', ordersResult], ['wishlist', wishlistResult], ['addresses', addressesResult]]
        .filter(([, result]) => result.status === 'rejected').map(([key]) => key));
      setLoading(false);
    });
    return () => { active = false; };
  }, [userId, loadAttempt]);
  const submitAddress = async (event) => {
    event.preventDefault();
    setAddressBusy(true);
    setError('');
    try {
      if (editingAddress) await editAddress(editingAddress.id, addressForm);
      else await createAddress(addressForm);
      setShowAddressForm(false);
      setEditingAddress(null);
      setAddresses(await getAddresses());
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAddressBusy(false);
    }
  };
  const openAddressForm = (address = null) => {
    setEditingAddress(address);
    const fields = blankAddress(user);
    if (address) for (const key of Object.keys(fields)) fields[key] = address[key] ?? '';
    setAddressForm(fields);
    setShowAddressForm(true);
  };
  const removeAddress = async (id) => {
    setAddressBusy(true);
    setError('');
    try {
      await deleteAddress(id);
      setRemovingAddress(null);
      if (editingAddress?.id === id) setShowAddressForm(false);
      setAddresses(await getAddresses());
    } catch (requestError) {
      setError(requestError.message);
    }
    setAddressBusy(false);
  };
  const submitProfile = async (event) => {
    event.preventDefault();
    setProfileBusy(true);
    setProfileMessage('');
    try {
      const saved = await saveProfile(profileForm);
      setProfileForm({ firstName: saved.firstName, lastName: saved.lastName, phone: saved.phone || '' });
      setProfileMessage('Profile updated successfully.');
    } catch (requestError) {
      setProfileMessage(requestError.message);
    } finally {
      setProfileBusy(false);
    }
  };
  const submitPassword = async (event) => {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordMessage('');
    try {
      const result = await changePassword(passwordForm);
      setPasswordMessage(result.message || 'Password changed.');
      setPasswordForm({ currentPassword: '', newPassword: '' });
    } catch (requestError) {
      setPasswordMessage(requestError.message);
    } finally {
      setPasswordBusy(false);
    }
  };
  const updateAddress = (field, value) => setAddressForm((current) => ({ ...current, [field]: value }));
  const removeWishlist = async (productId) => {
    setRemovingWishlist(productId);
    setError('');
    try {
      await toggleWishlist(productId);
      setWishlist(current => current.filter(item => item.product.id !== productId));
    } catch (requestError) { setError(requestError.message); }
    finally { setRemovingWishlist(null); }
  };
  const cancel = async orderId => {
    setPendingOrder(orderId);
    setError('');
    try { await cancelOrder(orderId); setOrders(await getOrders()); }
    catch (requestError) { setError(requestError.message); }
    finally { setPendingOrder(null); }
  };
  const submitReturn = async (event) => {
    event.preventDefault();
    if (!returnTarget) return;
    setReturnBusy(true);
    setReturnMessage('');
    try {
      await requestReturn(returnTarget.orderId, returnTarget.orderItemId, returnReason);
      setOrders(await getOrders());
      setReturnMessage(`Return requested for ${returnTarget.name}.`);
      setReturnTarget(null);
      setReturnReason('');
    } catch (requestError) {
      setReturnMessage(requestError.message);
    } finally {
      setReturnBusy(false);
    }
  };
  const blocked = tab !== 'profile' && (loading || loadFailures.includes(tab));
  const countLabels = {
    orders: [orders.length, 'order', 'orders'],
    wishlist: [wishlist.length, 'saved piece', 'saved pieces'],
    addresses: [addresses.length, 'saved address', 'saved addresses'],
  };
  const descriptions = { orders: 'Track orders and manage returns', wishlist: 'Find the pieces you saved', addresses: 'Manage delivery details', profile: 'Edit your details and sign-in options' };
  const addressField = (name, label, autoComplete, required = false, type = 'text') => (
    <label>{label}<input type={type} autoComplete={autoComplete} required={required}
      value={addressForm[name]} onChange={event => updateAddress(name, event.target.value)} /></label>
  );

  return <div className={styles.page}>
    <SiteHeader />
    <main className={styles.layout}>
      <div className={styles.welcome}>
        <p>My account</p>
        <h1>Hello, {user.firstName}</h1>
        <button type="button" onClick={signOut} className={styles.signOut}><LogOut size={16} /> Log out</button>
      </div>
      <nav className={styles.navigation} aria-label="Account">
        {Object.entries(sections).map(([key, { title, icon: Icon }]) => (
          <button type="button" aria-current={tab === key ? 'page' : undefined} key={key} onClick={() => setTab(key)}>
            <Icon size={17} aria-hidden="true" /> {title}
          </button>
        ))}
      </nav>
      <section className={styles.content} aria-labelledby="account-section">
        <h2 id="account-section">{({ orders: 'Your orders', addresses: 'Saved addresses', wishlist: 'Your wishlist', profile: 'Edit profile' })[tab] || 'Account overview'}</h2>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {tab !== 'profile' && loading && <p role="status">Loading account details…</p>}
        {!loading && (tab === 'overview' ? loadFailures.length > 0 : loadFailures.includes(tab)) &&
          <p role="alert">Some account details could not load. <button className={styles.secondary} onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></p>}

        {tab === 'overview' && <div className={styles.tiles}>
          {['orders', 'wishlist', 'addresses', 'profile'].map(key => {
            const { title, icon: Icon } = sections[key];
            const count = countLabels[key];
            return <button key={key} onClick={() => setTab(key)}>
              <Icon size={22} aria-hidden="true" />
              <strong>{title}</strong>
              <span>{descriptions[key]}</span>
              {count && !loading && !loadFailures.includes(key) && <span className={styles.count}>{count[0]} {count[count[0] === 1 ? 1 : 2]}</span>}
              <ArrowRight className={styles.tileArrow} size={18} aria-hidden="true" />
            </button>;
          })}
        </div>}

        {tab === 'orders' && !blocked && <>
          {returnMessage && <p role="status">{returnMessage}</p>}
          {orders.length ? orders.map(order => {
            const pending = order.status === 'PENDING' && ['RESERVED', 'RELEASED'].includes(order.inventoryStatus);
            const canResume = pending && new Date(order.paymentExpiresAt).getTime() > Date.now() && ['PENDING', 'FAILED'].includes(order.payment?.status);
            const canCancel = pending && !order.payment?.razorpayOrderId && !['AUTHORIZED', 'PAID', 'REFUNDED'].includes(order.payment?.status);
            return <article className={styles.orderCard} key={order.id}>
              <details>
                <summary className={styles.orderHeader}>
                  <span><strong>{order.orderNumber}</strong><small>{dateFormat.format(new Date(order.createdAt))}</small></span>
                  <span className={styles.badge}>{statusLabel(order.status)}</span>
                  <strong>{formatCurrency(order.totalCents / 100)}</strong>
                  <span className={styles.orderToggle}>Order details <ChevronDown size={17} aria-hidden="true" /></span>
                </summary>
                <div className={styles.orderDetails}>
                  <div className={styles.orderFacts}>
                    {order.shippingSnapshot && <div><h3>Shipping address</h3><ShippingDetails address={order.shippingSnapshot} /></div>}
                    {order.payment && <div><h3>Payment</h3><p>{statusLabel(order.payment.status)}{order.payment.gatewayPaymentId && <><br />Reference {order.payment.gatewayPaymentId}</>}</p></div>}
                    {order.shipment && <ShipmentDetails shipment={order.shipment} />}
                  </div>
                  {order.items?.length > 0 && <div className={styles.orderItems}><h3>Items</h3>
                    {order.items.map(item => {
                      const name = item.productName || item.product?.name || 'Product';
                      const returns = order.returnRequests?.filter(row => row.orderItemId === item.id) || [];
                      const eligible = order.status === 'DELIVERED' && order.shipment?.deliveredAt &&
                        Date.now() - new Date(order.shipment.deliveredAt).getTime() <= 30 * 86400000 && !returns.length;
                      return <div className={styles.orderItem} key={item.id}>
                        <div><strong>{name}</strong><p>{item.sku && item.sku + ' · '}Quantity {item.quantity}</p></div>
                        <strong>{formatCurrency(item.unitPriceCents * item.quantity / 100)}</strong>
                        {returns.map(row => <p className={styles.itemReturn} key={row.id}>Return {statusLabel(row.status)}{row.refunds?.map((refund, i) =>
                          <span key={i}> · {formatCurrency(refund.amountCents / 100)} {statusLabel(refund.status)}</span>)}</p>)}
                        {eligible && <button className={styles.secondary} onClick={() => {
                          setReturnTarget({ orderId: order.id, orderItemId: item.id, name });
                          setReturnReason('');
                          setReturnMessage('');
                        }}>Request a return</button>}
                      </div>;
                    })}
                  </div>}
                  {returnTarget?.orderId === order.id && <form className={styles.form} onSubmit={submitReturn}>
                    <label>Reason for returning all units of {returnTarget.name}<textarea autoFocus required minLength={5} maxLength={1000} value={returnReason} onChange={event => setReturnReason(event.target.value)} /></label>
                    <div className={styles.actions}><button className={styles.primary} disabled={returnBusy}>{returnBusy ? 'Submitting…' : 'Submit return'}</button><button type="button" className={styles.secondary} disabled={returnBusy} onClick={() => setReturnTarget(null)}>Keep item</button></div>
                  </form>}
                </div>
              </details>
              {(canResume || canCancel) && <div className={styles.orderActions}>
                {canResume && <Link className={styles.primary} to={'/checkout?order=' + encodeURIComponent(order.id)}>Resume checkout</Link>}
                {canCancel && <button disabled={pendingOrder !== null} className={styles.secondary} onClick={() => cancel(order.id)}>{pendingOrder === order.id ? 'Cancelling…' : 'Request cancellation'}</button>}
              </div>}
            </article>;
          }) : <EmptyState icon={Package} title="No orders yet"><p>After checkout, you can track delivery and manage returns here.</p><Link className={styles.primary} to="/shop">Browse jewellery</Link></EmptyState>}
          {orders.length > 0 && <p><Link to="/care#contact">Get help with an order</Link></p>}
        </>}

        {tab === 'wishlist' && !blocked && (wishlist.length ? <div className={styles.wishlistGrid}>
          {wishlist.map(({ id, product }) => {
            const image = product.images?.[0]?.url || product.image;
            return <article className={styles.wishlistCard} key={id}>
              <Link to={'/product/' + encodeURIComponent(product.slug)}>
                {image && <img src={image} loading="lazy" alt="" />}
                <h3>{product.name}</h3>
              </Link>
              <p>{product.material}</p>
              <button className={styles.secondary} aria-label={'Remove ' + product.name + ' from wishlist'} disabled={removingWishlist !== null} onClick={() => removeWishlist(product.id)}>{removingWishlist === product.id ? 'Removing…' : 'Remove'}</button>
            </article>;
          })}
        </div> : <EmptyState icon={Heart} title="No saved pieces yet"><p>Tap the heart on a piece to save it here.</p><Link className={styles.primary} to="/shop">Explore jewellery</Link></EmptyState>)}

        {tab === 'addresses' && !blocked && <>
          {!showAddressForm && addresses.length > 0 && <button className={styles.primary} disabled={addressBusy} onClick={() => openAddressForm()}>Add address</button>}
          {showAddressForm && <form className={styles.form} id="address-editor" onSubmit={submitAddress}>
            <h3>{editingAddress ? 'Edit address' : 'Add an address'}</h3>
            <div className={styles.formRow}>{addressField('firstName', 'First name', 'given-name', true)}{addressField('lastName', 'Last name', 'family-name', true)}</div>
            {addressField('line1', 'Street address', 'address-line1', true)}
            {addressField('line2', 'Apartment or suite (optional)', 'address-line2')}
            <div className={styles.formRow}>{addressField('city', 'City', 'address-level2', true)}{addressField('state', 'State or region (optional)', 'address-level1')}</div>
            <div className={styles.formRow}>{addressField('postalCode', 'Postal code', 'postal-code', true)}{addressField('country', 'Country', 'country-name', true)}</div>
            <div className={styles.formRow}>{addressField('label', 'Address label (optional)')}{addressField('phone', 'Phone (optional)', 'tel', false, 'tel')}</div>
            <label className={styles.checkbox}><input type="checkbox" disabled={editingAddress?.isDefault} checked={addressForm.isDefault} onChange={event => updateAddress('isDefault', event.target.checked)} /> Make this my default address</label>
            <div className={styles.actions}><button className={styles.primary} disabled={addressBusy}>{addressBusy ? 'Saving…' : 'Save address'}</button><button type="button" className={styles.secondary} disabled={addressBusy} onClick={() => setShowAddressForm(false)}>Cancel</button></div>
          </form>}
          {addresses.length ? <div className={styles.addressGrid}>{addresses.map(address => <article className={styles.addressCard} key={address.id}>
            <div className={styles.actions}><h3>{address.label || 'Address'}</h3>{address.isDefault && <span className={styles.badge}>Default</span>}</div>
            <ShippingDetails address={address} />
            {address.phone && <p>{address.phone}</p>}
            {removingAddress === address.id ? <div><p>Remove this saved address?</p><div className={styles.actions}>
              <button className={styles.secondary} disabled={addressBusy} onClick={() => removeAddress(address.id)}>Confirm removal</button>
              <button className={styles.secondary} disabled={addressBusy} onClick={() => setRemovingAddress(null)}>Keep address</button>
            </div></div> : <div className={styles.actions}>
              <button className={styles.secondary} disabled={addressBusy} onClick={() => openAddressForm(address)}>Edit</button>
              <button className={styles.secondary} disabled={addressBusy} onClick={() => setRemovingAddress(address.id)}>Remove</button>
            </div>}
          </article>)}</div> : !showAddressForm && <EmptyState icon={MapPin} title="No saved addresses yet"><p>Save a delivery address to make checkout quicker.</p><button className={styles.primary} onClick={() => openAddressForm()}>Add address</button></EmptyState>}
        </>}

        {tab === 'profile' && <div className={styles.profileGrid}>
          <form className={styles.form} onSubmit={submitProfile}>
            <h3>Personal details</h3>
            <label>First name<input autoComplete="given-name" value={profileForm.firstName} onChange={event => setProfileForm({ ...profileForm, firstName: event.target.value })} required /></label>
            <label>Last name<input autoComplete="family-name" value={profileForm.lastName} onChange={event => setProfileForm({ ...profileForm, lastName: event.target.value })} required /></label>
            <label>Phone (optional)<input type="tel" autoComplete="tel" value={profileForm.phone} onChange={event => setProfileForm({ ...profileForm, phone: event.target.value })} /></label>
            <button className={styles.primary} disabled={profileBusy}>{profileBusy ? 'Saving…' : 'Update profile'}</button>
            {profileMessage && <p role="status">{profileMessage}</p>}
          </form>
          <div className={styles.profileSecurity}>
            <section className={styles.form} aria-labelledby="account-email">
              <h3 id="account-email">Email and sign-in</h3>
              <p>{user.email}</p>
              <p className={styles.badge}>{user.emailVerifiedAt ? 'Email verified' : 'Email verification pending'}</p>
              {!user.emailVerifiedAt && <Link to="/verify-email">Request a verification email</Link>}
              <GoogleSignIn link />
            </section>
            <form className={styles.form} onSubmit={submitPassword}>
              <h3>Change password</h3>
              <label>Current password<input type="password" autoComplete="current-password" value={passwordForm.currentPassword} onChange={event => setPasswordForm({ ...passwordForm, currentPassword: event.target.value })} required /></label>
              <label>New password (at least 8 characters)<input type="password" autoComplete="new-password" value={passwordForm.newPassword} onChange={event => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} required minLength="8" /></label>
              <button className={styles.primary} disabled={passwordBusy}>{passwordBusy ? 'Saving…' : 'Change password'}</button>
              <Link to="/forgot-password">Reset or set a password by email</Link>
              {passwordMessage && <p role="status">{passwordMessage}</p>}
            </form>
          </div>
        </div>}
      </section>
    </main>
    <Footer />
  </div>;
}
