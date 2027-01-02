import type { QRCode } from "qrcode";

const MARGIN = 4;

/** Draws a QR code. Make it with create() of qrcode on the server */
export function QrCode({ qr, label, size = 224 }: { qr: QRCode; label: string; size?: number }) {
  const { modules } = qr;
  const side = modules.size + MARGIN * 2;
  let path = "";
  for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) {
    if (modules.get(y, x)) path += `M${x + MARGIN} ${y + MARGIN}h1v1h-1z`;
  }
  return (
    <svg viewBox={`0 0 ${side} ${side}`} width={size} height={size} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={`M0 0h${side}v${side}H0z`} fill="#fff" /><path d={path} fill="#000" />
    </svg>
  );
}
