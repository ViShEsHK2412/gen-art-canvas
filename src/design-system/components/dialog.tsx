import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import { IconButton } from './button';

export type DialogSize = 'sm' | 'md';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  /** Required: names the action and the object. Also the dialog's accessible name. */
  title: string;
  size?: DialogSize;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const FOCUSABLE = 'input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), [tabindex="0"]';

/**
 * Native <dialog> with showModal(): the page goes inert, focus is trapped, Escape closes, focus returns.
 * Focus opens on the first control of the body (or the footer), not on the close button.
 */
export function Dialog({ open, onClose, title, size = 'sm', children, footer, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Every way out (Escape, the close button, the parent) ends in the native close event; it reports
  // to onClose once, and not at all when the parent closed it.
  const isOpen = useRef(open);
  useEffect(() => {
    // The close event is queued as a task, so it reads this after the effect has run.
    isOpen.current = open;
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // showModal focuses the first focusable, the header's close button. A control that asked for
      // focus (autoFocus) keeps it; otherwise the first control of the body, then of the footer.
      if (!document.activeElement || document.activeElement.closest('.dialog__header'))
        (d.querySelector<HTMLElement>(`.dialog__body :is(${FOCUSABLE})`) ?? d.querySelector<HTMLElement>(`.dialog__footer :is(${FOCUSABLE})`))?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={cn('dialog', className)}
      data-size={size === 'sm' ? undefined : size}
      aria-labelledby={titleId}
      onClose={() => {
        if (isOpen.current) onClose();
      }}
    >
      <div className="dialog__header">
        <h2 className="dialog__title" id={titleId}>
          {title}
        </h2>
        {/* No tooltip: when it has focus, an open tooltip would take the first Escape away from the dialog. */}
        <IconButton className="ms-auto" variant="ghost" size="sm" icon="close" label="Close dialog" tooltip={false} onClick={() => ref.current?.close()} />
      </div>
      <div className="dialog__body">{children}</div>
      {footer && <div className="dialog__footer">{footer}</div>}
    </dialog>
  );
}
