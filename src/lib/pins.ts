// One symbol and color per kind of pin, shared by the map, the key, the lists and the cards.
// Pink shades = reported by people, amber = official.
export type PinKind = "x" | "news" | "311" | "road" | "river" | "sandbag";

export const PINS: Record<PinKind, { label: string; short: string; color: string; ink: string; glyph: string }> = {
  x: { label: "X post", short: "X post", color: "#f43f5e", ink: "#fff", glyph: '<path transform="translate(5.2 5.2) scale(.57)" d="M18.2 2.2h3.3l-7.2 8.3 8.5 11.2h-6.7l-5.2-6.8-6 6.8H1.7l7.7-8.8L1.3 2.2h6.8l4.7 6.2Zm-1.2 17.5h1.8L7.1 4.1H5.1Z" stroke-width=".8"/>' },
  news: { label: "News report", short: "News", color: "#c026d3", ink: "#fff", glyph: '<path d="M7 7.5h10M7 12h10M7 16.5h6" fill="none" stroke-width="2.2"/>' },
  "311": { label: "311 call", short: "311 call", color: "#fda4af", ink: "#4c0519", glyph: '<path d="M8.6 6.8 10.4 9.6 9.2 11.2c.8 1.7 1.9 2.8 3.6 3.6l1.6-1.2 2.8 1.8c0 1.2-.9 2.2-2.1 2.2C10.6 17.6 6.4 13.4 6.4 8.9c0-1.2 1-2.1 2.2-2.1Z" stroke="none"/>' },
  road: { label: "Flooded road (CHP, Caltrans)", short: "Road", color: "#f59e0b", ink: "#1c1917", glyph: '<path d="M6.5 15.5v-3l1.6-4h7.8l1.6 4v3ZM8 15.5V17M16 15.5V17M7 12h10" fill="none" stroke-width="1.9"/>' },
  river: { label: "River gauge", short: "River", color: "#fcd34d", ink: "#1c1917", glyph: '<path d="M6 9.5c2-2 4 2 6 0s4 2 6 0M6 14.5c2-2 4 2 6 0s4 2 6 0" fill="none" stroke-width="2.2"/>' },
  sandbag: { label: "Sandbag pickup", short: "Sandbags", color: "#d97706", ink: "#fff", glyph: '<path d="M12 6v8M8.5 11l3.5 3.5 3.5-3.5M7.5 17.5h9" fill="none" stroke-width="2.2"/>' },
};

/** The pin as SVG markup. `approximate` pins get a dashed edge; `color` overrides the fill (river level). */
export function pinSvg(kind: PinKind, opts: { approximate?: boolean; color?: string; size?: number } = {}): string {
  const p = PINS[kind];
  const size = opts.size ?? 24;
  const edge = opts.approximate ? 'stroke="#fff" stroke-width="1.2" stroke-dasharray="2.5 2"' : 'stroke="#fff" stroke-width="1.7"';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${opts.color ?? p.color}" ${edge}/><g transform="translate(12 12) scale(.9) translate(-12 -12)" fill="${p.ink}" stroke="${p.ink}" stroke-linecap="round" stroke-linejoin="round">${p.glyph}</g></svg>`;
}
