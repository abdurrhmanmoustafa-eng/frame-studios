import { BrowserWindow, nativeImage, type NativeImage } from 'electron';
export interface CapInfo { errors: { kind: string; text: string }[]; timelineDuration: number; timelines: number; hooks: number }
const MARK = 8;
class Shot {
  win: BrowserWindow; w = 0; h = 0; dead = false; born: Promise<void>; private want = -1; private got: ((b: Buffer) => void) | null = null;
  constructor() {
    this.win = new BrowserWindow({ show: false, width: 640, height: 360, frame: false, transparent: true, skipTaskbar: true, webPreferences: { offscreen: { deviceScaleFactor: 1 } as any, partition: 'scene', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, webSecurity: true, spellcheck: false } });
    const c = this.win.webContents; c.setFrameRate(240); c.setAudioMuted(true); c.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); c.setWindowOpenHandler(() => ({ action: 'deny' })); c.on('will-navigate', (e) => e.preventDefault()); c.on('render-process-gone', () => { this.dead = true; }); this.win.on('closed', () => { this.dead = true; }); this.born = c.loadURL('about:blank').then(() => { c.debugger.attach('1.3'); c.on('did-navigate', () => void this.size()); }).catch(() => { });
    c.on('paint', (_e, _d, img) => { if (!this.got) return; const s = img.getSize(); if (s.width !== this.w || s.height !== this.h + MARK) return; const b = img.toBitmap(); if (this.read(b) !== this.want + 1) return; const g = this.got; this.got = null; g(b.subarray(0, this.w * this.h * 4)); });
  }
  private read(b: Buffer): number { let v = 0, p = 0; const row = (this.h + 4) * this.w; const on = (i: number) => b[(row + i * 8 + 4) * 4 + 1] > 128; for (let i = 0; i < 20; i++) if (on(i)) { v |= 1 << i; p ^= 1; } return on(20) === !!p && on(21) === !p && on(22) && !on(23) ? v : -1; }
  size = () => this.w ? this.win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: this.w, height: this.h + MARK, deviceScaleFactor: 1, mobile: false }).catch(() => { }) : Promise.resolve();
  async load(url: string, w: number, h: number, ms = 20000): Promise<CapInfo> {
    this.w = w; this.h = h; const c = this.win.webContents; await this.born; await this.size();
    const go = (async () => { await c.loadURL(url); return c.executeJavaScript('window.__fsReady', true); })(); go.catch(() => { }); return race(go, ms, 'The scene took too long to load. It may contain an endless loop.', () => this.kill()) as Promise<CapInfo>;
  }
  js<T = any>(code: string, ms = 12000): Promise<T> { const p = this.win.webContents.executeJavaScript(code, true); p.catch(() => { }); return race(p, ms, 'The scene stopped responding.', () => this.kill()) as Promise<T>; }
  async frame(t: number, i: number, last?: { key: string | null; buf: Buffer }): Promise<{ key: string | null; buf: Buffer }> {
    for (let tries = 0; tries < 4; tries++) {
      this.want = i; let done: (b: Buffer) => void = () => { }; const p = new Promise<Buffer>((r) => (done = r)); this.got = done; const key = await this.js<string | null>(`__fs.seek(${t},${i})`); if (key && last && key === last.key) { this.got = null; return last; }
      let tm: NodeJS.Timeout | undefined, iv: NodeJS.Timeout | undefined; const b = await Promise.race([p, new Promise<null>((r) => { iv = setInterval(() => { if (!this.dead) this.win.webContents.invalidate(); }, 120); tm = setTimeout(() => r(null), 3000); })]); clearTimeout(tm); clearInterval(iv); if (b) return { key, buf: b }; this.got = null; if (this.dead) { this.kill(); throw new Error('The scene crashed while drawing.'); }
    } this.kill(); throw new Error('The scene stopped drawing.');
  }
  kill() { this.dead = true; if (!this.win.isDestroyed()) this.win.destroy(); }
}
function race<T>(p: Promise<T>, ms: number, msg: string, onFail: () => void): Promise<T> { let t: NodeJS.Timeout; return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => { onFail(); no(new Error(msg)); }, ms); })]).finally(() => clearTimeout(t)); }
const idle: Shot[] = [], busy = new Set<Shot>(); let out = 0; const MAX = 5; const queue: (() => void)[] = []; let reap: NodeJS.Timeout | null = null;
async function take(): Promise<Shot> { while (out >= MAX) await new Promise<void>((r) => queue.push(r)); out++; let s = idle.pop(); while (s?.dead) s = idle.pop(); s = s || new Shot(); busy.add(s); return s; }
function give(s: Shot) { out--; busy.delete(s); if (!s.dead) { s.born = s.win.webContents.loadURL('about:blank').catch(() => { }); idle.push(s); } queue.shift()?.(); if (reap) clearTimeout(reap); reap = setTimeout(() => closeShots(), 45000); }
/** Ends the drawing windows that are free, or all of them when the app is closing. */
export function closeShots(all = false) { while (idle.length) idle.pop()!.kill(); if (all) for (const s of busy) s.kill(); }
/** A page that went quiet or was ended by Windows, usually because the computer is short of memory. A fresh page can carry on. */
const stalled = (e: any) => /stopped drawing|crashed while drawing/.test(String(e?.message));
async function once<T>(fn: (s: Shot) => Promise<T>): Promise<T> { const s = await take(); try { return await fn(s); } finally { give(s); } }
export async function withShot<T>(fn: (s: Shot) => Promise<T>): Promise<T> { try { return await once(fn); } catch (e) { if (!stalled(e)) throw e; return once(fn); } }
/** For tests: ends the page that draws frame n, so the recovery can be checked. */
export const trip = { at: Number(process.env.FS_TRIP ?? -1) };

export interface CapOpts { width: number; height: number; fps: number; duration: number; workers?: number; signal?: AbortSignal; keyed?: boolean; onProgress?: (p: number) => void }
/** Draws every frame in order. Frames carry a marker, so a late or repeated paint can never be saved as the wrong frame. */
export async function captureFrames(url: string, o: CapOpts, write: (b: Buffer, i: number) => Promise<void>): Promise<void> {
  const total = Math.max(1, Math.round(o.duration * o.fps)), n = o.keyed ? 1 : Math.min(o.workers || 3, Math.max(1, Math.ceil(total / 12))); const ahead = Math.max(n, Math.min(n * 6, Math.floor(3e8 / (o.width * o.height * 4)))); let next = 0, wrote = 0, failed: any = null; const ready = new Map<number, Buffer>(); let wake: (() => void)[] = []; let chain = Promise.resolve();
  const drain = () => { chain = chain.then(async () => { while (ready.has(wrote)) { const b = ready.get(wrote)!; ready.delete(wrote); await write(b, wrote); wrote++; o.onProgress?.(wrote / total); const w = wake; wake = []; w.forEach((f) => f()); } }).catch((e) => { failed = failed || e; const w = wake; wake = []; w.forEach((f) => f()); }); return chain; };
  /* Each worker keeps the number of the frame it is on, so when its page stalls a fresh page draws that same frame and goes on. */
  const work = async () => { let i = -1, falls = 0; for (;;) { try { await once(async (s) => { await s.load(url, o.width, o.height); let last: { key: string | null; buf: Buffer } | undefined; for (;;) { if (failed) return; if (o.signal?.aborted) throw new Error('Stopped'); if (i < 0) { if (next >= total) return; if (next - wrote > ahead) { await new Promise<void>((r) => wake.push(r)); continue; } i = next++; } if (i === trip.at) { trip.at = -1; s.kill(); throw new Error('The scene crashed while drawing.'); } last = await s.frame(i / o.fps, i, last); ready.set(i, last.buf); i = -1; void drain(); } }); return; } catch (e) { if (!stalled(e) || failed || o.signal?.aborted || ++falls > 2) throw e; console.warn('[capture] fresh page for frame', i); } } };
  await Promise.all(Array.from({ length: n }, () => work().catch((e) => { failed = failed || e; const w = wake; wake = []; w.forEach((f) => f()); }))); await drain(); if (failed) throw failed; if (wrote !== total) throw new Error(`Only ${wrote} of ${total} frames were drawn.`);
}
export const toImage = (b: Buffer, w: number, h: number): NativeImage => nativeImage.createFromBitmap(b, { width: w, height: h });
export interface Look { info: CapInfo; frames: { t: number; img: NativeImage; ink: number }[]; issues: string[] }
/** Opens a scene, samples it, and reports what a person would notice: errors, cut-off text, empty frames, no motion. */
export async function inspectScene(url: string, o: { width: number; height: number; fps: number; duration: number }, times?: number[], overlay = false): Promise<Look> {
  return withShot(async (s) => {
    const info = await s.load(url, o.width, o.height); const D = o.duration, ts = times || [0.06, 0.25, 0.5, 0.75, 0.97].map((k) => Math.min(D - 1 / o.fps, D * k)); const frames: Look['frames'] = [], issues: string[] = []; let prev: Buffer | null = null, moved = false;
    for (const t of ts) { const f = Math.round(t * o.fps), { buf } = await s.frame(f / o.fps, f); const ink = spread(buf); if (prev && !moved) moved = differs(prev, buf); prev = Buffer.from(buf); frames.push({ t, img: toImage(prev, o.width, o.height), ink }); if (t > D * 0.2) { const r = await s.js<{ issues: string[] }>('__fs.inspect()'); for (const x of r.issues) if (!issues.includes(x)) issues.push(x); } }
    const errs = (await s.js<CapInfo['errors']>('JSON.parse(JSON.stringify(__fs.errors))')) || []; info.errors = errs; const mid = frames.filter((f) => f.t > D * 0.2 && f.t < D * 0.95); if (mid.length && mid.every((f) => f.ink < 3)) issues.unshift(overlay ? 'The overlay is empty' : 'The picture is blank'); else if (!moved && D > 0.6 && ts.length > 2) issues.push('Nothing moves in this scene'); return { info, frames, issues };
  });
}
function spread(b: Buffer): number { let n = 0, m = 0, q = 0; const st = Math.max(4, Math.floor(b.length / 4 / 9000)) * 4; for (let i = 0; i < b.length; i += st) { const v = (b[i] + b[i + 1] * 2 + b[i + 2]) / 4 + b[i + 3] * 0.5; n++; const d = v - m; m += d / n; q += d * (v - m); } return Math.sqrt(q / n); }
function differs(a: Buffer, b: Buffer): boolean { let d = 0; const st = Math.max(1, Math.floor(a.length / 4 / 20000)) * 4; for (let i = 0; i < a.length; i += st) if (Math.abs(a[i + 1] - b[i + 1]) > 12) d++; return d > 12; }
