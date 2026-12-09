import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  label: string;
  className?: string;
  /** Klik w przyciemnione tło zamyka okno. Nie dla kadrowania: przeciągnięcie poza okno też kończy się „klikiem” w tło. */
  closeOnBackdrop?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** Natywny <dialog> w trybie modalnym: warstwa nad mapą i panelem, Esc i blokada fokusu od przeglądarki. */
export function Modal({ label, className, closeOnBackdrop, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      className={`modal ${className ?? ''}`}
      aria-label={label}
      // Esc ma zamknąć tylko to okno, a nie też panel słupa (ten nasłuchuje Esc na window).
      onKeyDown={(e) => e.key === 'Escape' && e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Klik w przyciemnione tło trafia w sam <dialog>, nie w jego zawartość.
      onClick={(e) => closeOnBackdrop && e.target === e.currentTarget && onClose()}
    >
      {children}
    </dialog>
  );
}
