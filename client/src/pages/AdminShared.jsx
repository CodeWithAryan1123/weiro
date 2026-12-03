import Modal from '../components/Modal';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import styles from './Admin.module.css';

export function AdminResource({ load, page, search, status, range, extraKey = "{}", revision = 0, children }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([page, search, status, range, extraKey, revision, retry]);
  useEffect(() => {
    let active = true;
    load({ page, search, status, range, ...JSON.parse(extraKey) })
      .then(data => { if (active) setResult({ key: requestKey, data }); })
      .catch(error => { if (active) setResult({ key: requestKey, error: error.message }); });
    return () => { active = false; };
  }, [load, page, search, status, range, extraKey, requestKey]);
  if (result?.key !== requestKey) return <div className={styles.loadingState} role="status"><span>Loading records…</span><i /><i /><i /></div>;
  if (result.error) return <div className={styles.error} role="alert">{result.error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></div>;
  return children(result.data);
}

export function AdminList({ load, label, filterLabel, filterOptions, extra, initialStatus = '', initialSearch = '', revision = 0, children }) {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState(initialStatus);
  const [direction, setDirection] = useState('');
  const [audit, setAudit] = useState({});
  const [updates, setUpdates] = useState(0);
  return <>
    <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); setPage(1); setSearch(draft.trim()); }}>
      <label className={styles.search}><Search size={16} /><input aria-label={`Search ${label}`} maxLength={120}
        value={draft} onChange={event => setDraft(event.target.value)} placeholder={`Search ${label}`} /></label>
      <button type="submit" className={styles.textButton}>Search</button>
      {search && <button type="button" className={styles.textButton} onClick={() => { setDraft(''); setSearch(''); setPage(1); }}>Clear search</button>}
      {filterOptions && <label>{filterLabel} <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">All</option>
        {filterOptions.map(value => <option key={value}>{value}</option>)}
      </select></label>}
      <label>Sort order <select value={direction} onChange={e => { setDirection(e.target.value); setPage(1); }}>
        <option value="">Default</option><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
      {label === 'audit history' && [['actor','Administrator email'],['action','Action'],['from','From (UTC)'],['to','Through (UTC)']].map(([key, title]) =>
        <label key={key}>{title}<input type={['from','to'].includes(key) ? 'date' : 'search'} maxLength={120} value={audit[key] || ''}
          onChange={e => { setPage(1); setAudit({ ...audit, [key]: e.target.value }); }} /></label>)}
    </form>
    <AdminResource extraKey={JSON.stringify({ ...extra, ...audit, direction })} load={load} page={page} search={search} status={status} revision={revision + updates}>
      {({ items, pagination }) => <>
        {items.length > 0 && ['orders','products','inventory','customers','returns'].includes(label) &&
          <DownloadPage name={label + '-page-' + pagination.page} data={items} />}
        {children(items, () => setUpdates(n => n + 1), pagination.total)}
        {pagination.pages > 1 && <nav className={styles.pagination} aria-label={`${label} pages`}>
          <button disabled={pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.pages}</span>
          <button disabled={pagination.page >= pagination.pages} onClick={() => setPage(pagination.page + 1)}>Next</button>
        </nav>}
      </>}
    </AdminResource>
  </>;
}

export function DownloadPage({ name, data }) {
  return <a className={styles.textButton} download={'weiro-' + name + '.json'}
    href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data, null, 2))}>Export {name.replaceAll('-', ' ')} as JSON</a>;
}

export function ConfirmAction({ label, subject, message, action, onComplete }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { if (!busy) { setOpen(false); setError(''); } };
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await action();
      setOpen(false);
      onComplete();
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  };
  return <>
    <button type="button" className={styles.textButton} onClick={() => setOpen(true)}>{label}</button>
    {open && <Modal label={label} onClose={close}>
      <div className={styles.modalBackdrop} onClick={close}>
        <div className={styles.modalCard} onClick={event => event.stopPropagation()}>
          <h2>{label}</h2><p><strong>{subject}</strong></p><p>{message}</p>
          {error && <p role="alert" className={styles.inlineError}>{error}</p>}
          <div className={styles.actionRow}>
            <button type="button" className={styles.textButton} disabled={busy} onClick={close}>Cancel</button>
            <button type="button" className={styles.primary} disabled={busy} onClick={confirm}>{busy ? 'Saving…' : 'Confirm'}</button>
          </div>
        </div>
      </div>
    </Modal>}
  </>;
}

export function Panel({ title, children }) { return <article className={styles.panel}><div className={styles.panelHeader}><h2>{title}</h2></div>{children}</article>; }
export function Table({ headers, rows }) {
  return <div className={styles.tableWrap}><table>
    <thead><tr>{headers.map(header => <th key={header}>{header}</th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) =>
      <td key={cellIndex}>{cell}</td>)}</tr>) : <tr><td colSpan={headers.length} className={styles.empty}>No records found</td></tr>}</tbody>
  </table></div>;
}
