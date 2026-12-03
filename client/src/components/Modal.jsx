import { useEffect, useRef } from 'react';

export default function Modal({ label, onClose, initialFocus, returnFocus, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    const trigger = returnFocus?.current || document.activeElement;
    element.showModal();
    initialFocus?.current?.focus();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [initialFocus, returnFocus]);
  return <dialog className="store-dialog" ref={dialog} aria-label={label}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>{children}</dialog>;
}
