"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Answer } from "@/api/call";
import { send } from "@/api/client";
import { MealImage } from "@/components/cards/meal-row";
import { ja } from "@/lib/i18n/ja";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Allergen } from "@/lib/types";
import styles from "../../shop.module.css";

type Found = Answer<"POST /shop/pickups/lookup">;
type Refusal = Answer<"POST /shop/rights/:id/receive">["refusal"];
const t = shopText.handover;
/** Wide enough to read a code at arm's length, and small enough for a phone to keep up */
const SCAN_WIDTH = 640;
const SCAN_EVERY_MS = 200;

/** Reads the camera until a QR code is found. The same code runs on every phone, because Safari has no reader of its own */
function Camera({ onRead, onFail }: { onRead: (text: string) => void; onFail: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const handlers = useRef({ onRead, onFail });
  useEffect(() => { handlers.current = { onRead, onFail }; });
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    (async () => {
      const [{ default: jsQR }, opened] = await Promise.all([
        import("jsqr"), navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
      ]);
      stream = opened;
      if (stopped || !video.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      video.current.srcObject = stream;
      await video.current.play();
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const scan = () => {
        const { videoWidth, videoHeight } = video.current ?? {};
        if (stopped) return;
        if (videoWidth && videoHeight) {
          const width = Math.min(SCAN_WIDTH, videoWidth);
          const height = Math.round((videoHeight * width) / videoWidth);
          Object.assign(context.canvas, { width, height });
          context.drawImage(video.current!, 0, 0, width, height);
          const found = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" });
          if (found?.data) { handlers.current.onRead(found.data); return; }
        }
        timer = setTimeout(scan, SCAN_EVERY_MS);
      };
      scan();
    })().catch(() => { if (!stopped) handlers.current.onFail(); });
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, []);
  return <><video ref={video} className={styles.camera} playsInline muted aria-label={t.camera} /><p className="muted">{t.camera}</p></>;
}

export function Scanner({ allergens }: { allergens: Allergen[] }) {
  const [camera, setCamera] = useState(false);
  const [number, setNumber] = useState("");
  const [found, setFound] = useState<Found>(null);
  const [refusal, setRefusal] = useState<Refusal>(null);
  const [given, setGiven] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const look = (text: string) => {
    setCamera(false);
    start(async () => {
      try {
        const result = await send("POST /shop/pickups/lookup", { body: { code: text } });
        setFound(result); setRefusal(result?.refusal ?? null); setGiven(false); setMessage(result ? "" : t.notFound);
      } catch { setMessage(shopText.failed); }
    });
  };
  const reset = () => { setFound(null); setGiven(false); setNumber(""); setMessage(""); };
  if (found) {
    const names = allergens.filter((a) => found.allergens.includes(a.id)).map((a) => a.name).join("、");
    return (
      <section className={styles.stack} aria-live="polite">
        {given ? <p className={styles.ok} role="status">{t.given}</p>
          : refusal ? <p className={styles.stop} role="alert">{t.refusals[refusal]}</p> : found.late && <p className={styles.notice}>{t.late}</p>}
        <MealImage src={found.image} width={200} />
        <h2>{found.name}</h2>
        <p><b>{shopText.orders.allergens(names)}</b></p>
        <p>{shopText.orders.number(found.orderNumber)}<br />{ja.orders.window(found.start, found.end)}<br />{t.consumeBy(ja.dateTime(found.consumeBy))}</p>
        {refusal === "received" && found.receivedAt && <p>{t.receivedAt(ja.dateTime(found.receivedAt))}</p>}
        {message && <p className="error" role="alert">{message}</p>}
        {!given && !refusal && (
          <>
            <button className={styles.dark} disabled={pending} onClick={() => start(async () => {
              try {
                const { refusal: problem } = await send("POST /shop/rights/:id/receive", { params: { id: found.rightId } });
                setRefusal(problem); setGiven(problem === null); setMessage("");
              } catch { setMessage(shopText.failed); }
            })}>{t.give}</button>
            <p className="muted">{t.once}</p>
          </>
        )}
        <button onClick={reset}>{given || refusal ? t.next : shopText.cancel}</button>
      </section>
    );
  }
  return (
    <section className={styles.stack}>
      {camera ? <><Camera onRead={look} onFail={() => { setCamera(false); setMessage(t.noCamera); }} /><button onClick={() => setCamera(false)}>{t.stop}</button></>
        : <button className={styles.dark} disabled={pending} onClick={() => { setMessage(""); setCamera(true); }}>{t.scan}</button>}
      <form className={styles.stack} onSubmit={(event) => { event.preventDefault(); look(number); }}>
        <label className={styles.field}>{t.code}
          <input value={number} onChange={(event) => setNumber(event.target.value)} inputMode="numeric" autoComplete="off" maxLength={8} required /></label>
        <button disabled={pending}>{t.find}</button>
      </form>
      {message && <p className="error" role="alert">{message}</p>}
    </section>
  );
}
