/* A model places things in pixels, for the frame size it was told. This keeps that size with the code, so a scene can be drawn at any other size without being cut off. */
const NOTE = /^\s*<!--drawn (\d+)x(\d+)-->\s*/;
/** Writes the size a scene was drawn for at the top of its code, where it survives copies, versions and undo. */
export const stamp = (html: string, w: number, h: number) => `<!--drawn ${w}x${h}-->\n${html.replace(NOTE, '')}`;
/** The size a scene was drawn for. Built-in designs have none: they lay themselves out for any frame. */
export function drawnFor(html: string): [number, number] | null {
  const m = html.match(NOTE) || html.match(/#root\s*\{[^}]*?\bwidth:\s*(\d{3,4})px[^}]*?\bheight:\s*(\d{3,4})px/); return m ? [+m[1], +m[2]] : null;
}
export interface Fit { w: number; h: number; k: number; x: number; y: number; bars: boolean }
/** How to place a scene in a W by H frame: null when it already fits. The same shape fills the frame, another shape is shown whole. */
export function fitScene(html: string, W: number, H: number): Fit | null {
  const d = drawnFor(html); if (!d || (d[0] === W && d[1] === H)) return null; const a = W / d[0], b = H / d[1], bars = Math.abs(a / b - 1) > 0.02, k = bars ? Math.min(a, b) : Math.max(a, b);
  return { w: d[0], h: d[1], k, x: (W - d[0] * k) / 2, y: (H - d[1] * k) / 2, bars };
}
