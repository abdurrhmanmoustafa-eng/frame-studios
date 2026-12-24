import { spawn, execFile, type ChildProcess } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import { DATA, dir, file, getSettings, writeJson, readJson } from './store';

let found: { ffmpeg: string; ffprobe: string } | null = null;
/** Says what went wrong in FFmpeg. When it was ended from outside there is no reason in its text, so say that instead of quoting a harmless line. */
export function why(err: string, code: number | null): string { const l = err.trim().split(/\r?\n/).filter((x) => /error|invalid|fail|no such|denied|unable|cannot|could not|not found|unsupported|out of memory|no space/i.test(x) && !/^\s*(Stream|Metadata|Duration|encoder)/.test(x)).slice(-3); return l.length ? 'Video tool error: ' + l.join(' | ').slice(0, 500) : `The video tool stopped early (code ${code ?? 'none'}). The computer may be low on memory. Close other large apps and try again.`; }
export function resetFfmpeg() { found = null; }
export function ffmpegPaths(): { ffmpeg: string; ffprobe: string } | null {
  if (found && fs.existsSync(found.ffmpeg)) return found; const c: string[] = []; const s = getSettings().ffmpegPath; if (s) c.push(fs.existsSync(s) && fs.statSync(s).isDirectory() ? s : path.dirname(s));
  c.push(path.join(DATA, 'ffmpeg'), path.join(process.resourcesPath || '', 'ffmpeg'), ...(process.env.PATH || '').split(path.delimiter));
  const wg = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet'); c.push(path.join(wg, 'Links')); try { for (const p of fs.readdirSync(path.join(wg, 'Packages'))) if (/ffmpeg/i.test(p)) for (const q of fs.readdirSync(path.join(wg, 'Packages', p))) c.push(path.join(wg, 'Packages', p, q, 'bin')); } catch { /* not installed that way */ }
  for (const d of c) { const f = path.join(d, 'ffmpeg.exe'), g = path.join(d, 'ffprobe.exe'); if (d && fs.existsSync(f) && fs.existsSync(g)) return (found = { ffmpeg: f, ffprobe: g }); } return null;
}
const need = () => { const f = ffmpegPaths(); if (!f) throw new Error('FFmpeg is needed for video. Install it from Settings, then try again.'); return f; };
const live = new Set<ChildProcess>(); export const killAll = () => live.forEach((p) => p.kill());
export interface RunOpts { signal?: AbortSignal; onTime?: (sec: number) => void; cwd?: string }
export function ffmpeg(args: string[], o: RunOpts = {}): Promise<string> {
  return new Promise((ok, no) => {
    const p = spawn(need().ffmpeg, ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...args], { windowsHide: true, cwd: o.cwd }); live.add(p); let err = '', buf = '';
    const ab = () => p.kill(); o.signal?.addEventListener('abort', ab);
    p.stdout.on('data', (d) => { buf += d; const l = buf.split('\n'); buf = l.pop() || ''; for (const x of l) { const m = x.match(/^out_time_us=(\d+)/); if (m) o.onTime?.(+m[1] / 1e6); } }); p.stderr.on('data', (d) => { err += d; if (err.length > 2e6) err = err.slice(-1e6); });
    p.on('error', no); p.on('close', (c) => { live.delete(p); o.signal?.removeEventListener('abort', ab); if (o.signal?.aborted) no(new Error('Stopped')); else if (c === 0) ok(err); else no(new Error(why(err, c))); });
  });
}
export interface Pipe { write(b: Buffer): Promise<void>; end(): Promise<void>; kill(): void }
export function ffmpegPipe(args: string[], signal?: AbortSignal): Pipe {
  const p = spawn(need().ffmpeg, ['-hide_banner', '-y', '-loglevel', 'error', ...args], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }); live.add(p); let err = '', closed = false, fail: Error | null = null; p.stderr!.on('data', (d) => (err += d)); p.stdin!.on('error', (e) => (fail = fail || e));
  const done = new Promise<void>((ok, no) => { p.on('error', no); p.on('close', (c) => { closed = true; live.delete(p); if (c === 0) ok(); else no(new Error(why(err, c))); }); }); done.catch(() => { }); signal?.addEventListener('abort', () => p.kill());
  return { write: async (b) => { if (closed || fail) { await done; throw fail || new Error('Video tool stopped early'); } if (!p.stdin!.write(b)) await Promise.race([new Promise<void>((r) => p.stdin!.once('drain', r)), done]); }, end: () => { p.stdin!.end(); return done; }, kill: () => p.kill() };
}
export interface Probe { duration: number; width: number; height: number; fps: number; hasVideo: boolean; hasAudio: boolean; codec: string; pix: string; size: number; audioCodec: string }
export function probe(f: string): Promise<Probe> {
  return new Promise((ok, no) => execFile(need().ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f], { windowsHide: true, maxBuffer: 2e7 }, (e, out) => {
    if (e) return no(new Error('This file could not be read as video, sound or a picture.')); const j = JSON.parse(out), v = j.streams.find((s: any) => s.codec_type === 'video' && !s.disposition?.attached_pic), a = j.streams.find((s: any) => s.codec_type === 'audio');
    const r = String(v?.avg_frame_rate && v.avg_frame_rate !== '0/0' ? v.avg_frame_rate : v?.r_frame_rate || '0/1').split('/'); const rot = Math.abs(+(v?.side_data_list?.find((s: any) => s.rotation != null)?.rotation ?? v?.tags?.rotate ?? 0)) % 180 === 90;
    ok({ duration: +(j.format.duration || v?.duration || a?.duration || 0), width: v ? (rot ? v.height : v.width) : 0, height: v ? (rot ? v.width : v.height) : 0, fps: +r[0] / (+r[1] || 1) || 0, hasVideo: !!v, hasAudio: !!a, codec: v?.codec_name || '', pix: v?.pix_fmt || '', size: +(j.format.size || 0), audioCodec: a?.codec_name || '' });
  }));
}
export async function frameAt(src: string, t: number, out: string, w = 480) { await ffmpeg(['-ss', String(Math.max(0, t)), '-i', src, '-frames:v', '1', '-vf', `scale='min(${w},iw)':-2`, '-q:v', '4', '-update', '1', out]); return out; }
export async function peaks(assetId: string, src: string): Promise<number[]> {
  const f = file('peaks', assetId + '.json'); const c = readJson<number[] | null>(f, null); if (c) return c;
  const raw = path.join(dir('tmp'), assetId + '.pcm'); await ffmpeg(['-i', src, '-vn', '-ac', '1', '-ar', '4000', '-f', 's16le', raw]); const b = fs.readFileSync(raw); fs.rmSync(raw, { force: true }); const s = new Int16Array(b.buffer, b.byteOffset, b.length >> 1), n = 80, o: number[] = []; for (let i = 0; i < s.length; i += n) { let m = 0; for (let j = i; j < Math.min(i + n, s.length); j++) { const v = Math.abs(s[j]); if (v > m) m = v; } o.push(Math.round((m / 32768) * 100) / 100); } writeJson(f, o); return o; // 50 per second
}
/** Times of hard cuts, found on a small copy of the picture so a long video stays quick. */
export async function cuts(src: string, secs = 180): Promise<number[]> { const log = await ffmpeg(['-t', String(secs), '-i', src, '-an', '-vf', "scale=160:-2,fps=12,select='gt(scene,0.28)',showinfo", '-f', 'null', '-']); return [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => +m[1]).filter((t) => t > 0.2); }
export async function silences(src: string, db = -34, min = 0.45): Promise<[number, number][]> {
  const e = await ffmpeg(['-i', src, '-vn', '-af', `silencedetect=noise=${db}dB:d=${min}`, '-f', 'null', '-']); const r: [number, number][] = []; let s = -1; for (const m of e.matchAll(/silence_(start|end): (-?[\d.]+)/g)) { if (m[1] === 'start') s = Math.max(0, +m[2]); else if (s >= 0) { r.push([s, +m[2]]); s = -1; } } if (s >= 0) r.push([s, (await probe(src)).duration]); return r;
}
/** The first graphics encoder that really works here, at this size. Being listed by FFmpeg is not enough: drivers can be too old. */
export interface HwEncoder { id: 'h264_nvenc' | 'h264_qsv' | 'h264_amf'; name: string }
const HW: HwEncoder[] = [{ id: 'h264_nvenc', name: 'NVIDIA' }, { id: 'h264_qsv', name: 'Intel' }, { id: 'h264_amf', name: 'AMD' }]; const hw = new Map<string, Promise<HwEncoder | null>>();
export function hwEncoder(w = 1280, h = 720): Promise<HwEncoder | null> { const k = w + 'x' + h; if (!hw.has(k)) hw.set(k, (async () => { for (const e of HW) if (await ffmpeg(['-f', 'lavfi', '-i', `testsrc=s=${w}x${h}:d=0.2`, '-pix_fmt', 'nv12', '-c:v', e.id, '-f', 'null', '-']).then(() => true, () => false)) return e; return null; })()); return hw.get(k)!; }
export function hwArgs(e: HwEncoder, q: number): string[] { return e.id === 'h264_nvenc' ? ['-c:v', e.id, '-preset', 'p5', '-rc', 'vbr', '-cq', String(q), '-b:v', '0', '-pix_fmt', 'yuv420p'] : e.id === 'h264_qsv' ? ['-c:v', e.id, '-preset', 'medium', '-global_quality', String(q), '-pix_fmt', 'nv12'] : ['-c:v', e.id, '-quality', 'balanced', '-rc', 'cqp', '-qp_i', String(q), '-qp_p', String(q + 2), '-pix_fmt', 'nv12']; }
