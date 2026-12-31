import { pinSvg, type PinKind } from "@/lib/pins";

/** The same symbol as on the map. Decorative: always pair it with text. */
export function PinIcon({ kind, size = 16 }: { kind: PinKind; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: pinSvg(kind, { size }) }} />;
}
