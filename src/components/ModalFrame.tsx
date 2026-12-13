import { ReactNode, useLayoutEffect, useRef } from 'react';

export default function ModalFrame({ children, className, labelId, onClose, closeOnBackdrop = true }: {
  children: ReactNode;
  className: string;
  labelId: string;
  onClose: () => void;
  closeOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className={className} aria-modal="true" aria-labelledby={labelId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (closeOnBackdrop && pressedBackdrop.current && event.target === event.currentTarget) onClose();
        pressedBackdrop.current = false;
      }}>
      {children}
    </dialog>
  );
}
