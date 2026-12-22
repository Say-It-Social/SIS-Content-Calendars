import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';
import './modal.css';

/**
 * A pop-up card: a title bar with a close button, a body that scrolls, and an optional footer that
 * stays in view. Centred on desktop, a bottom sheet on phones. Escape or a click outside closes it,
 * and focus returns to where it was.
 */
export default function Modal({ label, title, onClose, children, footer, wide }: {
  label?: string; title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  // The latest onClose, so the set-up below runs once when the pop-up opens. Running it again on every
  // change sent focus back to the first box while someone was typing in another one.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', key);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, []);
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className={`modal-box${wide ? ' wide' : ''}`} role="dialog" aria-modal="true"
        aria-label={label ?? (typeof title === 'string' ? title : undefined)} tabIndex={-1}>
        <div className="modal-head">
          <h2 className="modal-title">{title}</h2>
          <button type="button" className="modal-x" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
