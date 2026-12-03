import Modal from '../components/Modal';
import { useCallback, useState } from 'react';
import * as adminApi from '../services/adminApi';
import styles from './Admin.module.css';
import { AdminList, Panel, Table } from './AdminShared';

export function Inventory({ data, onRefresh }) {
  const [target, setTarget] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [threshold, setThreshold] = useState(0);
  const [history, setHistory] = useState(null);
  const historyLoad = useCallback(filters => adminApi.getMovements(history.variantId, filters), [history]);
  const [adjustError, setAdjustError] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const submitAdjustment = async (event) => {
    event.preventDefault();
    setAdjustError('');
    setAdjusting(true);
    try {
      await adminApi.adjustInventory(target.variantId, Number(amount), reason, Number(threshold) === target.lowStockAt ? undefined : threshold);
      setTarget(null);
      setAmount('');
      onRefresh();
    } catch (err) {
      setAdjustError(err.message);
    } finally {
      setAdjusting(false);
    }
  };
  return <>
    {target && <Modal label="Adjust stock" onClose={() => !adjusting && setTarget(null)}><div className={styles.modalBackdrop} onClick={() => !adjusting && setTarget(null)}>
      <form className={styles.modalCard} onClick={(e) => e.stopPropagation()} onSubmit={submitAdjustment}>
        <h2>Adjust stock</h2>
        <p className={styles.modalSub}>{target.product.name} — {target.variant.name} (On hand: {target.quantity})</p>
        {adjustError && <p className={styles.inlineError}>{adjustError}</p>}
        <label>Quantity adjustment (+/-)<input required type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 10 or -2" /></label>
        <label>Low-stock threshold<input type="number" min="0" required value={threshold} onChange={e => setThreshold(e.target.value)} /></label>
        <label>Reason<input required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
          <button className={styles.primary} disabled={adjusting}>{adjusting ? 'Applying…' : 'Apply adjustment'}</button>
          <button type="button" className={styles.textButton} disabled={adjusting} onClick={() => setTarget(null)}>Cancel</button>
        </div>
      </form>
    </div></Modal>}
    {history && <Panel title={'Movement history · ' + history.variant.sku}><button onClick={() => setHistory(null)}>Close history</button>
      <AdminList key={history.variantId} label="movements" load={historyLoad}>{rows => <Table headers={['Date','Quantity change','Reason']} rows={rows.map(row => [new Date(row.createdAt).toLocaleString(), row.quantity, row.reason])} />}</AdminList></Panel>}
    <Panel title="Inventory movement"><Table headers={['Product', 'Variant', 'On hand', 'Reserved', 'Available', 'Low-stock threshold', 'Adjust', 'History']} rows={data.map((item) => [item.product.name, item.variant.name, item.quantity, item.reserved, item.quantity - item.reserved, item.lowStockAt, <button key={item.variantId} className={styles.textButton} onClick={() => { setTarget(item); setAmount('0'); setThreshold(item.lowStockAt); setReason(''); setAdjustError(''); }}>Adjust stock</button>, <button key={item.id} onClick={() => setHistory(item)}>History</button>])} /></Panel>
  </>;
}
