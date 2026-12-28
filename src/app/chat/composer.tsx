"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import styles from "./chat.module.css";
import { TEXT_MAX } from "./conditions";

type Props = {
  pending: boolean;
  /** 送れなかったら false を返す。書いた文は入力欄に戻る */
  onSend: (text: string) => Promise<boolean>;
  onOpenPanel?: (opener: HTMLElement) => void;
};

/** 画面の下の入力欄 */
export function Composer({ pending, onSend, onOpenPanel }: Props) {
  const m = useMessages().chat;
  const [text, setText] = useState("");
  const empty = !text.trim();

  async function submit() {
    if (pending || empty) return;
    setText("");
    if (!(await onSend(text))) setText((current) => current || text);
  }

  return (
    <>
      <form className={styles.composer} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <textarea
          rows={1}
          value={text}
          maxLength={TEXT_MAX}
          autoComplete="off"
          enterKeyHint="send"
          aria-label={m.placeholder}
          aria-describedby="composer-note"
          placeholder={m.placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Safari では、変換を決める Enter の isComposing が false になり、keyCode だけが 229 になる
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            void submit();
          }}
        />
        <div className={styles.tools}>
          {onOpenPanel && (
            <button type="button" className={styles.sliders} onClick={(e) => onOpenPanel(e.currentTarget)}>
              <Icon name="sliders" />
              {m.chooseConditions}
            </button>
          )}
          <button type="submit" className={styles.send} aria-label={m.send} aria-disabled={pending || empty}>
            <Icon name="send" />
          </button>
        </div>
      </form>
      <p id="composer-note" className={styles.note}>{m.privacy}</p>
    </>
  );
}
