import { useCallback, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import * as adminApi from '../services/adminApi';
import styles from './Admin.module.css';
import { formatPaise } from '../utils/adminCurrency';
import { AdminResource, AdminList, ConfirmAction, Panel, Table } from './AdminShared';

const fulfillmentAction = {
  PROCESSING: 'Start preparing',
  SHIPPED: 'Mark shipped',
  DELIVERED: 'Mark delivered',
  CANCELLED: 'Cancel unpaid order',
};

function OrderFulfillment({ order, onRefresh }) {
  const [carrier, setCarrier] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const canCancel = order.status === 'PENDING' && !order.payment?.razorpayOrderId &&
    !['AUTHORIZED', 'PAID', 'REFUNDED'].includes(order.payment?.status) &&
    ['RESERVED', 'RELEASED'].includes(order.inventoryStatus);
  const paidFulfillment = order.inventoryStatus === 'CONSUMED' &&
    (order.payment?.status === 'PAID' || (order.status === 'SHIPPED' && order.payment?.status === 'REFUNDED'));
  const nextStatus = canCancel ? 'CANCELLED' : paidFulfillment && { PAID: 'PROCESSING', PROCESSING: 'SHIPPED', SHIPPED: 'DELIVERED' }[order.status];
  if (!nextStatus) return null;
  const shipping = nextStatus === 'SHIPPED';
  return <div className={styles.orderBlock}>
    <h3>Fulfillment</h3>
    {shipping && <div className={styles.actionRow}>
      <label>Carrier<input value={carrier} maxLength={120} onChange={event => setCarrier(event.target.value)} /></label>
      <label>Tracking number<input value={trackingCode} maxLength={200} onChange={event => setTrackingCode(event.target.value)} /></label>
    </div>}
    {shipping && (!carrier.trim() || !trackingCode.trim()) ? <p>Enter the carrier and tracking number to mark this order shipped.</p>
      : <ConfirmAction label={fulfillmentAction[nextStatus]} subject={order.orderNumber}
        message={shipping ? carrier + ' · ' + trackingCode : 'This updates the customer’s order status.'}
        action={() => adminApi.updateOrderStatus(order.id, nextStatus, shipping ? { carrier, trackingCode } : {})} onComplete={onRefresh} />}
  </div>;
}

export function Orders({ data, total, onRefresh }) {
  return <Panel title={`${total} orders`}>
    {!data.length && <p className={styles.empty}>No matching orders.</p>}
    <div className={styles.orderList}>{data.map(order => <OrderCard key={order.id} order={order} onRefresh={onRefresh} />)}</div>
  </Panel>;
}

function OrderCard({ order, onRefresh }) {
  const [open, setOpen] = useState(false);
  const load = useCallback(() => adminApi.getOrderDetails(order.id), [order.id]);
  return <details className={styles.orderCard} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>
          <span><strong>{order.orderNumber}</strong><small>{order.user?.email}</small></span>
          <span className={styles.orderStatus}>{order.status.toLowerCase().replaceAll('_', ' ')}</span>
          <span>{formatPaise(order.totalCents)}</span>
          <span className={styles.orderLabel}>Order details <ChevronDown size={16} aria-hidden="true" /></span>
        </summary>
        {open && <AdminResource load={load}>{details => <div className={styles.orderBody}>
          <p>Placed {new Date(order.createdAt).toLocaleDateString('en-IN')}{order.payment?.status && ' · Payment ' + order.payment.status.toLowerCase()}</p>
          {details.subtotalCents != null && <p>Subtotal {formatPaise(details.subtotalCents)} · Discount {formatPaise(details.discountCents)} · Shipping {formatPaise(details.shippingCents)}</p>}
          {details.shippingSnapshot && <p>Deliver to {Object.values(details.shippingSnapshot).filter(value => typeof value === 'string').join(', ') || 'Address unavailable'}</p>}
          {details.shipment?.trackingCode && <p>Tracking {details.shipment.carrier} · {details.shipment.trackingCode}</p>}
          {details.items?.length > 0 && <div className={styles.orderBlock}><h3>Items</h3><ul>
            {details.items.map(item => <li key={item.id}>{item.productName} × {item.quantity} {item.unitPriceCents != null && ' at ' + formatPaise(item.unitPriceCents)} {item.sku && ' · ' + item.sku}</li>)}
          </ul></div>}
          {order.payment?.paymentAttempts?.length > 0 && <div className={styles.orderBlock}><h3>Payment needs review</h3>
            {order.payment.paymentAttempts.map(attempt => <p key={attempt.id}>{attempt.razorpayPaymentId} · {attempt.reviewReason || attempt.status}</p>)}
          </div>}
          <OrderFulfillment order={order} onRefresh={onRefresh} />
          <div className={styles.orderBlock}><h3>Refunds</h3><OrderRefunds order={order} onRefresh={onRefresh} /></div>
        </div>}</AdminResource>}
      </details>;
}

export function Returns() {
  return <AdminList label="returns" load={adminApi.getReturns} filterLabel="Return status" filterOptions={['REQUESTED','APPROVED','REJECTED','RECEIVED','REFUNDED']}>
    {(items, refresh) => <Panel title="Returns">{items.length ? items.map(row => <ReturnActions key={row.id} row={row} onRefresh={refresh} />) : <p>No return requests.</p>}</Panel>}
  </AdminList>;
}

function ReturnActions({ row, onRefresh }) {
  const [restock, setRestock] = useState(false);
  const [amount, setAmount] = useState((row.maximumCents / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(status) {
    setBusy(true);
    setError('');
    try {
      const amountCents = Math.round(Number(amount) * 100);
      if (status === 'REFUNDED' && !window.confirm('Issue a refund of ' + formatPaise(amountCents) + '?')) return;
      await adminApi.updateReturn(row, { status, restock, amountCents }, 'return-' + row.id + '-' + row.refunds.length);
      onRefresh();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <article><h3>{row.orderNumber} / {row.orderItem.productName}</h3>
    <p>{row.orderItem.sku} / Quantity {row.orderItem.quantity} / {row.status}</p><p>{row.reason}</p>
    {row.refunds.map((refund, i) => <p key={i}>{formatPaise(refund.amountCents)} / {refund.status}</p>)}
    {row.status === 'REQUESTED' && <><button disabled={busy} onClick={() => act('APPROVED')}>Approve</button>
      <button disabled={busy} onClick={() => act('REJECTED')}>Reject</button></>}
    {row.status === 'APPROVED' && <><label><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />All returned units are fit for resale</label>
      <button disabled={busy} onClick={() => act('RECEIVED')}>Record receipt</button></>}
    {row.status === 'RECEIVED' && row.maximumCents === 0 && <p>No merchandise refund due.</p>}
    {row.status === 'RECEIVED' && row.maximumCents > 0 && row.refunds.every((item) => item.status === 'FAILED') && <form onSubmit={(e) => { e.preventDefault(); act('REFUNDED'); }}>
      <label>Refund amount (INR)<input required type="number" min="0.01" max={row.maximumCents / 100} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <button disabled={busy}>Issue return refund</button></form>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

function OrderRefunds({ order, onRefresh }) {
  const { payment } = order;
  const storageKey = `weiro-refund-attempt:${order.id}`;
  const [attempt, setAttempt] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey)); } catch { return null; }
  });
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!payment?.razorpayPaymentId || !['PAID', 'REFUNDED'].includes(payment.status)) return null;
  const refunds = payment.refunds || [];
  const remaining = payment.amountCents - refunds.reduce((total, refund) => total + (refund.status === 'FAILED' ? 0 : refund.amountCents), 0);

  function remember(value) {
    setAttempt(value);
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The server retains the request once received. */ }
  }

  async function submit(event) {
    event.preventDefault();
    const paise = attempt?.amountCents ?? (amount.trim() ? Math.round(Number(amount) * 100) : remaining);
    if (!Number.isSafeInteger(paise) || paise <= 0 || (!attempt && paise > remaining)) {
      setError('Enter an amount within the available captured balance.');
      return;
    }
    if (!attempt && !window.confirm(`Refund ${formatPaise(paise)} for order ${order.orderNumber}?`)) return;
    const current = attempt || { key: crypto.randomUUID(), amountCents: paise };
    remember(current);
    setBusy(true);
    setError('');
    try {
      const refund = await adminApi.refundOrder(order.id, current.amountCents, current.key);
      remember(null);
      if (refund.status === 'FAILED') setError('Razorpay rejected the refund. No amount was deducted.');
      else onRefresh();
    } catch (requestError) {
      if ([400, 403, 404, 409].includes(requestError.status)) remember(null);
      setError(requestError.message);
    } finally { setBusy(false); }
  }

  return <details>
    <summary>{refunds.length ? `${refunds.length} refund${refunds.length === 1 ? '' : 's'}` : 'Manage refunds'}</summary>
    {refunds.length > 0 && <ul>{refunds.map((refund) =>
      <li key={refund.id}>{formatPaise(refund.amountCents)} · {refund.status.toLowerCase()}</li>
    )}</ul>}
    {!payment.refundLedgerComplete && <p>Historical refund needs reconciliation.</p>}
    {payment.refundLedgerComplete && (attempt || (payment.status === 'PAID' && remaining > 0)) && <form onSubmit={submit}>
      {attempt ? <p>Retry ${formatPaise(attempt.amountCents)}</p> : <label>Amount in ₹
        <input type="number" min="0.01" step="0.01" max={remaining / 100} placeholder="Full remaining balance"
          value={amount} onChange={(event) => setAmount(event.target.value)} disabled={busy} />
      </label>}
      <button type="submit" className={styles.textButton} disabled={busy}>{attempt ? 'Retry refund request' : 'Review refund'}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </details>;
}

export function Customers({ data, total }) {
  const [selected, setSelected] = useState(null);
  const load = useCallback(filters => adminApi.getOrders({ ...filters, customerId: selected.id }), [selected]);
  return <><Panel title={total + ' customers'}><Table headers={['Customer', 'Email', 'Orders', 'Joined']} rows={data.map(customer => [
    <button key={customer.id} onClick={() => setSelected(customer)}>{customer.firstName} {customer.lastName}</button>,
    customer.email, customer._count.orders, new Date(customer.createdAt).toLocaleDateString()])} /></Panel>
    {selected && <Panel title={'Purchase history · ' + selected.email}><button onClick={() => setSelected(null)}>Close history</button>
      <AdminList key={selected.id} label="customer orders" load={load}>{items => <Table headers={['Order','Date','Status','Payment','Total']} rows={items.map(row =>
        [<Link key={row.id} to={'/admin?' + new URLSearchParams({ tab: 'orders', search: row.orderNumber })}>{row.orderNumber}</Link>,
          new Date(row.createdAt).toLocaleDateString(), row.status, row.payment?.status || 'Awaiting payment', formatPaise(row.totalCents)])} />}</AdminList></Panel>}
  </>;
}
