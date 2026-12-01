import { useState } from 'react';
import { createAddress } from '../services/addressApi';
import styles from '../pages/Checkout.module.css';

const fields = [
  ['firstName', 'First name', 'given-name'], ['lastName', 'Last name', 'family-name'],
  ['line1', 'Street address', 'address-line1'], ['line2', 'Apartment or suite (optional)', 'address-line2'],
  ['city', 'City', 'address-level2'], ['state', 'State or region (optional)', 'address-level1'],
  ['postalCode', 'Postal code', 'postal-code'], ['country', 'Country', 'country-name'],
];

export default function CheckoutAddressForm({ user, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try { onSaved(await createAddress(values)); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <form className={styles.addressForm} onSubmit={save}>
    {fields.map(([name, label, autoComplete]) => <label key={name}>{label}
      <input name={name} autoComplete={'shipping ' + autoComplete} required={!['line2', 'state'].includes(name)}
        defaultValue={['firstName', 'lastName'].includes(name) ? user[name] : ''} />
    </label>)}
    {error && <p role="alert">{error}</p>}
    <button className={styles.next} disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
  </form>;
}
