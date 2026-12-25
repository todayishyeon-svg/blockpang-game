import type { KeyboardEvent, ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import './Dialog.css';

interface DialogProps {
  label: string;
  /** 없으면 바깥을 눌러도 닫히지 않는다. */
  onClose?: () => void;
  sheet?: boolean;
  children: ReactNode;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled)';

export function Dialog({ label, onClose, sheet = false, children }: DialogProps) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose?.();
    if (e.key !== 'Tab' || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const edge = e.shiftKey ? items[0] : items.at(-1);
    const atStart = e.shiftKey && document.activeElement === box.current;
    if (!atStart && document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? items.at(-1) : items[0])?.focus();
  };

  return (
    <div className="dialog-layer" onKeyDown={onKeyDown}>
      <div className="dialog-back" onClick={onClose} />
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={sheet ? 'dialog dialog-sheet' : 'dialog dialog-center'}>
        {children}
      </div>
    </div>
  );
}
