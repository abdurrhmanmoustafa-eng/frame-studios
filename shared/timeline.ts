import type { Clip, Project, Track, Word, EditOp, Scene, SceneControl, StyleDef } from './types';

export const uid = (p = '') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
export const round = (t: number, fps = 30) => Math.round(t * fps) / fps;
export const clipEnd = (c: Clip) => c.start + c.duration;
export const duration = (p: Pick<Project, 'clips'>) => p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
export const neutral = () => ({ brightness: 0, contrast: 0, saturation: 0, warmth: 0 });
export const ASPECTS: Record<string, [number, number]> = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '21:9': [21, 9] };
export const COLOR_LOOKS: Record<string, { brightness: number; contrast: number; saturation: number; warmth: number }> = {
  None: neutral(), Punch: { brightness: 0.02, contrast: 0.18, saturation: 0.25, warmth: 0 }, 'Warm film': { brightness: 0.02, contrast: 0.08, saturation: 0.05, warmth: 0.35 },
  Cool: { brightness: 0, contrast: 0.1, saturation: -0.05, warmth: -0.35 }, Mono: { brightness: 0, contrast: 0.15, saturation: -1, warmth: 0 },
  Faded: { brightness: 0.06, contrast: -0.15, saturation: -0.2, warmth: 0.1 }, Night: { brightness: -0.12, contrast: 0.12, saturation: -0.2, warmth: -0.25 },
};

export function dims(aspect: string, res: number): [number, number] {
  const [a, b] = ASPECTS[aspect] || ASPECTS['16:9'];
  const even = (n: number) => Math.round(n / 2) * 2;
  return a >= b ? (a === b ? [res, res] : [even((res * a) / b), res]) : [res, even((res * b) / a)];
}

export function newTrack(kind: Track['kind'], name: string, extra: Partial<Track> = {}): Track {
  return { id: uid('t'), kind, name, muted: false, hidden: false, locked: false, volume: 1, ...extra };
}
export function newClip(c: Partial<Clip> & { trackId: string; kind: Clip['kind'] }): Clip {
  return { id: uid('c'), name: '', start: 0, duration: 3, in: 0, speed: 1, volume: 1, fadeIn: 0, fadeOut: 0, x: 0.5, y: 0.5, scale: 1, opacity: 1, fit: 'cover', focusX: 0.5, focusY: 0.5, color: neutral(), ...c } as Clip;
}
export function defaultTracks(): Track[] {
  return [newTrack('video', 'Video'), newTrack('video', 'Graphics'), newTrack('caption', 'Captions'), newTrack('audio', 'Voice'), newTrack('audio', 'Music', { duck: true, volume: 0.6 }), newTrack('audio', 'Effects')];
}
export const trackBy = (p: Project, name: string) => p.tracks.find((t) => t.name === name) || p.tracks.find((t) => t.name.startsWith(name));
export const clipsOn = (p: Project, trackId: string) => p.clips.filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start);

export function ensureTrack(p: Project, kind: Track['kind'], name: string, extra: Partial<Track> = {}): [Project, Track] {
  const f = p.tracks.find((t) => t.kind === kind && t.name === name);
  if (f) return [p, f];
  const t = newTrack(kind, name, extra);
  const tracks = [...p.tracks];
  const last = tracks.map((x) => x.kind).lastIndexOf(kind);
  tracks.splice(last < 0 ? tracks.length : last + 1, 0, t);
  return [{ ...p, tracks }, t];
}

/** First free start on a track at or after `at`, so clips never overlap on one track. */
export function freeSpot(p: Project, trackId: string, at: number, len: number, skip?: string): number {
  let t = Math.max(0, at);
  for (const c of clipsOn(p, trackId)) {
    if (c.id === skip) continue;
    if (t + len <= c.start + 1e-4) break;
    if (t < clipEnd(c) - 1e-4) t = clipEnd(c);
  }
  return t;
}

export function splitClip(p: Project, id: string, at: number): Project {
  const c = p.clips.find((x) => x.id === id);
  if (!c || at <= c.start + 0.02 || at >= clipEnd(c) - 0.02) return p;
  const l = at - c.start;
  const a: Clip = { ...c, duration: l, fadeOut: 0 };
  const b: Clip = { ...c, id: uid('c'), start: at, duration: c.duration - l, in: c.in + l * c.speed, fadeIn: 0, transition: undefined };
  if (c.zoom) { const m = c.zoom.from + ((c.zoom.to - c.zoom.from) * l) / c.duration; a.zoom = { from: c.zoom.from, to: m }; b.zoom = { from: m, to: c.zoom.to }; }
  if (c.caption) {
    a.caption = { ...c.caption, words: c.caption.words.filter((w) => w.t0 < l) };
    b.caption = { ...c.caption, words: c.caption.words.filter((w) => w.t0 >= l).map((w) => ({ ...w, t0: w.t0 - l, t1: w.t1 - l })) }; b.in = 0;
  }
  return { ...p, clips: p.clips.flatMap((x) => (x.id === id ? [a, b] : [x])) };
}

/** Remove a time range from every unlocked track and close the gap. Music keeps playing and is only shortened. */
export function cutRange(p: Project, from: number, to: number): Project {
  if (to - from < 0.01) return p;
  const len = to - from, map = (t: number) => (t <= from ? t : t >= to ? t - len : from);
  const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id));
  const out: Clip[] = [];
  for (const c of p.clips) {
    const s = c.start, e = clipEnd(c);
    if (locked.has(c.trackId) || e <= from + 1e-4) { out.push(c); continue; }
    if (s >= to - 1e-4) { out.push({ ...c, start: s - len }); continue; }
    if (c.role === 'music') { const d = map(e) - map(s); if (d > 0.05) out.push({ ...c, start: map(s), duration: d }); continue; }
    if (c.kind === 'caption' && c.caption) {
      const ns = map(s), d = map(e) - ns; if (d < 0.1) continue;
      const words = c.caption.words.flatMap((w) => { const m = s + (w.t0 + w.t1) / 2; if (m >= from && m < to) return []; const t0 = map(s + w.t0) - ns; return [{ ...w, t0, t1: Math.max(t0 + 0.04, map(s + w.t1) - ns) }]; });
      if (words.length) out.push({ ...c, start: ns, duration: d, caption: { ...c.caption, words } });
      continue;
    }
    const left = from - s > 0.02, right = e - to > 0.02;
    if (left) out.push({ ...c, duration: from - s, ...(right || c.fadeOut ? { fadeOut: 0 } : {}) });
    if (right) out.push({ ...c, id: left ? uid('c') : c.id, start: from, duration: e - to, in: c.in + (to - s) * (c.kind === 'scene' ? 1 : c.speed), fadeIn: 0, transition: left ? undefined : c.transition });
  }
  return { ...p, clips: out };
}
/** Changes a clip's speed. Everything after it, on every track, moves along so nothing falls out of step. */
export function retime(p: Project, id: string, rate: number): Project {
  const c = p.clips.find((x) => x.id === id); if (!c || c.kind === 'scene' || c.kind === 'caption') return p;
  rate = Math.max(0.25, Math.min(8, rate)); const s = c.start, e = clipEnd(c), nd = (c.duration * c.speed) / rate, k = nd / c.duration, d = nd - c.duration;
  const main = p.tracks.find((t) => t.kind === 'video')?.id === c.trackId, map = (t: number) => (t <= s ? t : t >= e - 1e-4 ? t + d : s + (t - s) * k);
  const locked = new Set(p.tracks.filter((t) => t.locked).map((t) => t.id));
  return { ...p, clips: p.clips.map((x) => {
    if (x.id === id) return { ...x, speed: rate, duration: nd }; if (locked.has(x.trackId) || (!main && x.trackId !== c.trackId)) return x;
    if (x.role === 'music' && x.start < e - 1e-3) return clipEnd(x) >= e - 1e-3 ? { ...x, duration: Math.max(0.1, x.duration + d) } : x;
    if (x.kind === 'caption' && x.caption) { const ns = map(x.start); return { ...x, start: ns, duration: map(clipEnd(x)) - ns, caption: { ...x.caption, words: x.caption.words.map((w) => ({ ...w, t0: map(x.start + w.t0) - ns, t1: map(x.start + w.t1) - ns })) } }; }
    return x.start > s + 1e-3 ? { ...x, start: map(x.start) } : x;
  }) };
}
export function cutRanges(p: Project, ranges: [number, number][]): Project {
  const r = mergeRanges(ranges);
  for (let i = r.length - 1; i >= 0; i--) p = cutRange(p, r[i][0], r[i][1]);
  return p;
}
export function mergeRanges(r: [number, number][]): [number, number][] {
  const s = r.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]); const o: [number, number][] = [];
  for (const [a, b] of s) { const l = o[o.length - 1]; if (l && a <= l[1] + 0.001) l[1] = Math.max(l[1], b); else o.push([a, b]); }
  return o;
}
export function closeGaps(p: Project, trackId: string): Project {
  let t = 0; const map = new Map<string, number>();
  for (const c of clipsOn(p, trackId)) { map.set(c.id, t); t += c.duration; }
  return { ...p, clips: p.clips.map((c) => (map.has(c.id) ? { ...c, start: map.get(c.id)! } : c)) };
}

export interface TWord extends Word { clipId: string; i: number }
/** Words as they fall on the timeline, from each clip's source transcript. */
export function timelineWords(p: Project, transcripts: Record<string, Word[]>): TWord[] {
  const out: TWord[] = [];
  const hidden = new Set(p.tracks.filter((t) => t.muted).map((t) => t.id));
  for (const c of p.clips) {
    if ((c.kind !== 'media' && c.kind !== 'audio') || !c.assetId || hidden.has(c.trackId) || c.muted) continue;
    const ws = transcripts[c.assetId]; if (!ws) continue;
    const end = c.in + c.duration * c.speed;
    ws.forEach((w, i) => { const m = (w.t0 + w.t1) / 2; if (m >= c.in && m < end) out.push({ text: w.text, clipId: c.id, i, t0: Math.max(c.start, c.start + (w.t0 - c.in) / c.speed), t1: Math.min(clipEnd(c), c.start + (w.t1 - c.in) / c.speed) }); });
  }
  return out.sort((a, b) => a.t0 - b.t0);
}
const FILLER = /^(um+|uh+|uhm+|erm+|er|ah+|hmm+|mm+|mhm|eh)$/i;
export function fillerRanges(words: Word[]): [number, number][] {
  const r: [number, number][] = [];
  words.forEach((w, i) => {
    const t = w.text.replace(/[^\p{L}']/gu, '');
    const nxt = words[i + 1];
    if (FILLER.test(t)) r.push([w.t0, nxt ? Math.min(nxt.t0, w.t1 + 0.25) : w.t1]);
    else if (nxt && t.length > 1 && t.toLowerCase() === nxt.text.replace(/[^\p{L}']/gu, '').toLowerCase() && nxt.t0 - w.t1 < 0.5) r.push([w.t0, nxt.t0]);
  });
  return r;
}
export function gapRanges(words: Word[], total: number, min = 0.6, keep = 0.12): [number, number][] {
  const r: [number, number][] = []; let last = 0;
  for (const w of words) { if (w.t0 - last > min) r.push([last ? last + keep : 0, w.t0 - keep]); last = Math.max(last, w.t1); }
  if (total - last > min) r.push([last + keep, total]);
  return r.filter(([a, b]) => b - a > 0.08);
}
export function captionsFrom(words: Word[], p: Project, style: string, position = 0.82): Clip | null {
  if (!words.length) return null;
  const tr = p.tracks.find((t) => t.kind === 'caption'); if (!tr) return null;
  const start = Math.max(0, words[0].t0 - 0.05), end = Math.min(duration(p) || Infinity, words[words.length - 1].t1 + 0.4);
  return newClip({ trackId: tr.id, kind: 'caption', name: 'Captions', start, duration: Math.max(0.5, end - start), caption: { style, position, size: 1, words: words.map((w) => ({ text: w.text, t0: w.t0 - start, t1: w.t1 - start })) } });
}

export function kitControls(layout: string, f: any): SceneControl[] {
  const T = (id: string, label: string, value: any, type: SceneControl['type'] = 'text'): SceneControl => ({ id, label, type, value });
  const base: Record<string, SceneControl[]> = {
    title: [T('kicker', 'Small line', f.kicker ?? ''), T('title', 'Headline', f.title ?? 'Your headline', 'longtext'), T('sub', 'Supporting line', f.sub ?? '', 'longtext')],
    points: [T('title', 'Headline', f.title ?? 'Three reasons'), T('items', 'Points', f.items ?? ['First point', 'Second point', 'Third point'], 'list')],
    stat: [T('kicker', 'Small line', f.kicker ?? ''), T('value', 'Number', f.value ?? '87%'), T('sub', 'What it means', f.sub ?? '', 'longtext')],
    bars: [T('title', 'Headline', f.title ?? 'By the numbers'), T('items', 'Bars (label: number)', f.items ?? ['Mon: 40', 'Tue: 65', 'Wed: 90'], 'list')],
    quote: [T('title', 'Quote', f.title ?? 'It changed how we work.', 'longtext'), T('sub', 'Who said it', f.sub ?? '')],
    image: [{ id: 'image', label: 'Picture', type: 'image', value: f.image ?? '' }, T('title', 'Headline', f.title ?? 'See it in action'), T('sub', 'Supporting line', f.sub ?? '', 'longtext')],
    logo: [{ id: 'image', label: 'Logo', type: 'image', value: f.image ?? '' }, T('title', 'Name', f.title ?? 'Frame Studios'), T('sub', 'Tagline', f.sub ?? '')],
    end: [T('title', 'Closing line', f.title ?? 'Start today'), T('sub', 'Button or link', f.sub ?? 'yourwebsite.com'), { id: 'image', label: 'Logo', type: 'image', value: f.image ?? '' }],
  };
  return base[layout] || base.title;
}
export const KIT_LAYOUTS = ['title', 'points', 'stat', 'bars', 'quote', 'image', 'logo', 'end'];
export function kitScene(style: StyleDef, layout: string, fields: any, dur: number, extra: Partial<Scene> = {}): Scene {
  const c = style.palette;
  const controls: SceneControl[] = [...kitControls(layout, fields),
    { id: 'bg', label: 'Background', type: 'color', value: c.bg }, { id: 'fg', label: 'Text', type: 'color', value: c.fg }, { id: 'a', label: 'Main colour', type: 'color', value: c.a },
    { id: 'b', label: 'Second colour', type: 'color', value: c.b }, { id: 'c', label: 'Third colour', type: 'color', value: c.c }, { id: 'size', label: 'Text size', type: 'number', value: 1, min: 0.5, max: 1.5, step: 0.05 }];
  const kit = style.base || style.id;
  const html = `<div id="root" data-composition-id="main" data-duration="${dur}"></div>\n<script>FSKit.scene({ style: ${JSON.stringify(kit)}, layout: ${JSON.stringify(layout)} });</script>`;
  return { id: uid('s'), title: String(fields.title || fields.value || layout[0].toUpperCase() + layout.slice(1)), html, controls, vars: {}, duration: dur, status: 'ready', versions: [], kit: { style: kit, layout }, seed: 7, ...extra };
}
export function kitUses(style: string) { return style; }

export interface OpCtx { transcripts: Record<string, Word[]>; silences?: Record<string, [number, number][]>; scenes?: Record<string, Scene>; styles: StyleDef[] }
/** Applies the edits that are pure timeline changes. Times are all measured on the timeline before the edit, so cuts run last. */
export function applyOps(p: Project, ops: EditOp[], ctx: OpCtx): Project {
  const cuts: [number, number][] = []; type M = Clip & { _sp?: number; _mv?: number };
  let moved = false; const hadCaptions = p.clips.find((c) => c.kind === 'caption')?.caption;
  const total = duration(p); const main = () => p.tracks.find((t) => t.kind === 'video')!.id;
  const at = (t: any) => Math.max(0, Math.min(total, Number(t) || 0));
  const upd = (ids: Set<string>, fn: (c: Clip) => Clip) => { p = { ...p, clips: p.clips.map((c) => (ids.has(c.id) ? fn(c) : c)) }; };
  const pick = (o: EditOp): Set<string> => {
    if (o.clipId && o.clipId !== 'all') return new Set([o.clipId]);
    const vis = p.clips.filter((c) => c.kind === 'media');
    if (o.from != null && o.to != null) return new Set(vis.filter((c) => c.start < o.to && clipEnd(c) > o.from).map((c) => c.id));
    return new Set(vis.map((c) => c.id));
  };
  const isolate = (from: number, to: number) => { for (const c of [...p.clips]) if (c.kind === 'media') { p = splitClip(p, c.id, from); } for (const c of [...p.clips]) if (c.kind === 'media') { p = splitClip(p, c.id, to); } };
  const words = () => timelineWords(p, ctx.transcripts);
  for (const o of ops) switch (o.op) {
    case 'cut': cuts.push([at(o.from), at(o.to)]); break;
    case 'keep_only': { const k = mergeRanges((o.ranges || []).map((r: any) => [at(r.from), at(r.to)])); let l = 0; for (const [a, b] of k) { cuts.push([l, a]); l = b; } cuts.push([l, total]); break; }
    case 'remove_silence': {
      const w = words(); if (w.length) cuts.push(...gapRanges(w, total, o.minGap || 0.6, o.keep || 0.12));
      else for (const c of p.clips) if (c.kind === 'media' && c.assetId) for (const [a, b] of ctx.silences?.[c.assetId] || []) { const s = c.start + (a - c.in) / c.speed + 0.1, e = c.start + (b - c.in) / c.speed - 0.1; const x = Math.max(s, c.start), y = Math.min(e, clipEnd(c)); if (y - x > 0.15) cuts.push([x, y]); }
      break;
    }
    case 'remove_fillers': cuts.push(...fillerRanges(words())); break;
    case 'speed': {
      const r = Math.max(0.25, Math.min(8, Number(o.rate) || 1)); let ids: Set<string>;
      if (o.from != null && o.to != null) { const a = at(o.from), b = at(o.to); isolate(a, b); ids = new Set(p.clips.filter((c) => c.kind === 'media' && c.trackId === main() && c.start >= a - 0.03 && clipEnd(c) <= b + 0.03).map((c) => c.id)); } else ids = o.clipId && o.clipId !== 'all' ? new Set([o.clipId as string]) : new Set(p.clips.filter((c) => c.kind === 'media' && c.trackId === main()).map((c) => c.id));
      upd(ids, (c) => ({ ...c, _sp: r }) as M); break;
    }
    case 'volume': { const v = Math.max(0, Math.min(3, Number(o.value) || 0)); if (o.track) { p = { ...p, tracks: p.tracks.map((t) => (t.name.toLowerCase() === String(o.track).toLowerCase() ? { ...t, volume: v } : t)) }; } else upd(o.clipId ? new Set([o.clipId]) : pick(o), (c) => ({ ...c, volume: v })); break; }
    case 'color': { const look = COLOR_LOOKS[o.look as string]; const col = { ...neutral(), ...(look || {}) }; for (const k of ['brightness', 'contrast', 'saturation', 'warmth'] as const) if (typeof o[k] === 'number') col[k] = Math.max(-1, Math.min(1, o[k])); upd(pick(o), (c) => ({ ...c, color: col })); break; }
    case 'reframe': { const [w, h] = dims(o.aspect || '9:16', Math.min(p.width, p.height)); p = { ...p, width: w, height: h, options: { ...p.options, aspect: o.aspect || '9:16' } }; const ids = new Set(p.clips.filter((c) => c.kind === 'media').map((c) => c.id)); upd(ids, (c) => ({ ...c, fit: 'cover', focusX: Math.max(0, Math.min(1, o.focus?.[c.id] ?? o.focusX ?? c.focusX)) })); break; }
    case 'zoom': { const a = at(o.from), b = at(o.to); if (b - a > 0.1) { isolate(a, b); upd(new Set(p.clips.filter((c) => c.kind === 'media' && c.start >= a - 0.02 && clipEnd(c) <= b + 0.02).map((c) => c.id)), (c) => ({ ...c, zoom: o.slow ? { from: 1, to: o.scale || 1.2 } : { from: o.scale || 1.2, to: o.scale || 1.2 }, focusX: o.x ?? c.focusX, focusY: o.y ?? c.focusY })); } break; }
    case 'transition': { const ids = o.clipId && o.clipId !== 'all' ? new Set([o.clipId as string]) : new Set(clipsOn(p, p.tracks.find((t) => t.kind === 'video')!.id).slice(1).map((c) => c.id)); upd(ids, (c) => ({ ...c, transition: { type: o.type || 'fade', duration: Math.min(1.5, o.duration || 0.4) } })); break; }
    case 'move': { const to = at(o.to); let ids: Set<string>; if (o.from != null && o.until != null) { const a = at(o.from), b = at(o.until); isolate(a, b); ids = new Set(p.clips.filter((c) => c.trackId === main() && c.start >= a - 0.03 && clipEnd(c) <= b + 0.03).map((c) => c.id)); } else ids = new Set([o.clipId as string]); if (to > 0.05 && to < total - 0.05) isolate(to, to); upd(ids, (c) => ({ ...c, _mv: to }) as M); moved = true; break; }
    case 'captions': { p = { ...p, clips: p.clips.filter((c) => c.kind !== 'caption') }; const c = captionsFrom(words(), p, o.style || 'pop', o.position ?? 0.82); if (c) p = { ...p, clips: [...p.clips, c] }; break; }
    case 'title': {
      const st = ctx.styles.find((s) => s.id === o.style) || ctx.styles.find((s) => s.id === (p.options.style || 'meadow')) || ctx.styles[0];
      const full = o.layout === 'end' || o.layout === 'full'; const d = Math.max(1.5, Number(o.duration) || 3);
      const sc = full ? kitScene(st, o.layout === 'end' ? 'end' : 'title', { title: o.text, sub: o.sub }, d) : overlayScene(o.layout || 'lower-third', o.text || '', o.sub || '', d, st);
      p = addScene(p, sc, full ? (o.layout === 'end' ? total : at(o.start)) : at(o.start), !full, 'Graphics'); break;
    }
    case 'fade': upd(pick(o), (c) => ({ ...c, fadeIn: o.in ?? c.fadeIn, fadeOut: o.out ?? c.fadeOut })); break;
    case 'delete': p = { ...p, clips: p.clips.filter((c) => c.id !== o.clipId) }; break;
  }
  p = cutRanges(p, cuts);
  if (moved) {
    const gone = (t: number) => mergeRanges(cuts).reduce((s, [a, b]) => s + Math.max(0, Math.min(t, b) - a), 0);
    for (const tr of p.tracks.filter((t) => t.kind !== 'caption')) { const cs = clipsOn(p, tr.id) as M[], mv = cs.filter((c) => c._mv != null); if (!mv.length) continue; const rest = cs.filter((c) => c._mv == null);
      for (const m of mv) { const to = m._mv! - gone(m._mv!); let i = rest.findIndex((c) => c.start >= to - 0.05); if (i < 0) i = rest.length; rest.splice(i, 0, { ...m, _mv: undefined, start: to - 1e-4 }); }
      let t = 0; const map = new Map(rest.map((c) => { const s = t; t += c.duration; return [c.id, s] as [string, number]; })); p = { ...p, clips: p.clips.map((c) => (map.has(c.id) ? { ...c, start: map.get(c.id)! } : c)) }; }
  }
  for (const c of p.clips.filter((x) => (x as M)._sp).sort((a, b) => a.start - b.start)) p = retime(p, c.id, (c as M)._sp!);
  p = { ...p, clips: p.clips.map((c) => { const { _sp, _mv, ...x } = c as M; void _sp; void _mv; return x as Clip; }) };
  if (moved && hadCaptions && !ops.some((o) => o.op === 'captions')) { const c = captionsFrom(timelineWords(p, ctx.transcripts), p, hadCaptions.style, hadCaptions.position); if (c) p = { ...p, clips: [...p.clips.filter((x) => x.kind !== 'caption'), { ...c, caption: { ...c.caption!, size: hadCaptions.size, color: hadCaptions.color } }] }; }
  return p;
}
export function addScene(p: Project, sc: Scene, start: number, overlay: boolean, trackName: string): Project {
  let tr = p.tracks.find((t) => t.name === trackName && t.kind === 'video') || p.tracks.filter((t) => t.kind === 'video').pop()!;
  const hit = clipsOn(p, tr.id).some((c) => c.start < start + sc.duration - 0.01 && clipEnd(c) > start + 0.01);
  if (hit) { let t: Track; [p, t] = ensureTrack(p, 'video', trackName + ' ' + (p.tracks.filter((x) => x.name.startsWith(trackName)).length + 1)); tr = t; }
  sc = { ...sc, transparent: overlay };
  return { ...p, scenes: { ...p.scenes, [sc.id]: sc }, clips: [...p.clips, newClip({ trackId: tr.id, kind: 'scene', sceneId: sc.id, name: sc.title, start, duration: sc.duration })] };
}
export function overlayScene(layout: string, title: string, sub: string, dur: number, st: StyleDef): Scene {
  const controls: SceneControl[] = [{ id: 'title', label: 'Text', type: 'text', value: title }, { id: 'sub', label: 'Second line', type: 'text', value: sub },
    { id: 'a', label: 'Main colour', type: 'color', value: '#bce943' }, { id: 'fg', label: 'Text', type: 'color', value: '#0f110f' }, { id: 'size', label: 'Size', type: 'number', value: 1, min: 0.5, max: 2, step: 0.05 },
    { id: 'px', label: 'Left to right', type: 'number', value: layout === 'callout' ? 0.6 : 0.07, min: 0, max: 0.9, step: 0.01 }, { id: 'py', label: 'Top to bottom', type: 'number', value: layout === 'callout' ? 0.3 : layout === 'label' ? 0.08 : 0.74, min: 0, max: 0.92, step: 0.01 }];
  void st;
  return { id: uid('s'), title: title || layout, html: `<div id="root" data-composition-id="main" data-duration="${dur}"></div>\n<script>FSKit.overlay({ layout: ${JSON.stringify(layout)} });</script>`, controls, vars: {}, duration: dur, transparent: true, status: 'ready', versions: [], seed: 7 };
}
export const defaultOptions = (): Project['options'] => ({ aspect: '16:9', length: 20, fps: 30, resolution: 1080, pace: 'Balanced', intensity: 60, mood: 'Confident', palette: 'From the style', camera: 'Designer picks', transitions: 'Match the style', texture: 'From the style', captions: 'off', narrator: false, language: 'English', music: 'auto', sfx: true, versions: 1, cap: 2, quality: 'standard', style: 'meadow' });
export const fmtTime = (t: number, fps?: number) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); const b = `${m}:${String(s).padStart(2, '0')}`; return fps ? `${b}.${String(Math.floor((t % 1) * fps + 1e-6)).padStart(2, '0')}` : b; };
