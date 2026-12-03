import { lazy, Suspense, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { createPortal } from 'react-dom';
import Modal from './Modal';

const SearchOverlay = lazy(() => import('./SearchOverlay'));

export default function SearchButton({ className, showLabel = false, initiallyOpen = false }) {
  const [open, setOpen] = useState(initiallyOpen);
  const input = useRef(null);
  const trigger = useRef(null);
  const close = () => setOpen(false);
  return <>
    <button type="button" aria-label="Search" aria-haspopup="dialog" className={className} ref={trigger} onClick={() => setOpen(true)}>
      <Search size={showLabel ? 15 : 18} />{showLabel && ' Search'}
    </button>
    {open && <Suspense fallback={<span role="status">Loading search…</span>}>{createPortal(<Modal label="Search products" onClose={close} initialFocus={input} returnFocus={trigger}>
      <SearchOverlay onClose={close} input={input} />
    </Modal>, document.body)}</Suspense>}
  </>;
}

