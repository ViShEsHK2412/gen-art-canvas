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

/** Native <dialog> with showModal(): the page goes inert, focus is trapped, Escape closes, focus returns. */
export function Dialog({ open, onClose, title, size = 'sm', children, footer, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={cn('dialog', className)} data-size={size === 'sm' ? undefined : size} aria-labelledby={titleId} onClose={onClose} onCancel={onClose}>
      <div className="dialog__header">
        <h2 className="dialog__title" id={titleId}>
          {title}
        </h2>
        {/* No tooltip: focused on open, it would show at once and the first Escape would close it, not the dialog. */}
        <IconButton className="ms-auto" variant="ghost" size="sm" icon="close" label="Close dialog" tooltip={false} onClick={onClose} />
      </div>
      <div className="dialog__body">{children}</div>
      {footer && <div className="dialog__footer">{footer}</div>}
    </dialog>
  );
}
