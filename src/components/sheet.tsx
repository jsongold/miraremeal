"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useRef } from "react";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";
import styles from "./sheet.module.css";

const Close = createContext(() => {});

/** For content that closes its own sheet. Closing twice does nothing */
export const useCloseSheet = () => use(Close);

/** Slides up over the screen that opened it. Every way of closing goes back in the history, or calls onClose if given */
export function Sheet({ label, compact, onClose, children }: {
  label: string;
  /** As tall as its content, instead of almost the whole screen */
  compact?: boolean;
  onClose?: () => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element>(null);
  const closing = useRef(false);

  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    // The browser only returns the focus when the dialog closes itself, not when it is removed
    return () => (opener.current as HTMLElement | null)?.focus({ preventScroll: true });
  }, []);

  function close() {
    if (closing.current) return;
    closing.current = true;
    if (onClose) onClose();
    else router.back();
  }

  return (
    <dialog ref={dialog} className={`${styles.sheet} ${compact ? styles.compact : ""}`} aria-label={label} onClose={close}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={styles.content}><Close value={close}>{children}</Close></div>
    </dialog>
  );
}

export function CloseSheetButton() {
  const close = useCloseSheet();
  return (
    <button type="button" className={styles.close} aria-label={useMessages().item.close} onClick={close}>
      <Icon name="down" />
    </button>
  );
}
