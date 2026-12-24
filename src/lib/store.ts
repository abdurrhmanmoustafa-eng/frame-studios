import { create } from 'zustand';
import type { DocKind, Docs } from '../../shared/craft'; import { codeReady } from '../../shared/models';
import type { Asset, Brand, CodeProvider, Job, ModelRef, Project, ProjectMeta, Settings, StyleDef, VideoProvider, Word } from '../../shared/types';
declare global { interface Window { studio: { call: (n: string, a?: any) => Promise<any>; on: (cb: (ev: string, d: any) => void) => () => void; pathFor: (f: File) => string } } }
export type Page = 'home' | 'agent' | 'code' | 'generate' | 'editor' | 'shorts' | 'shots' | 'remix' | 'ads' | 'apps' | 'audio' | 'templates' | 'library' | 'boards' | 'projects' | 'assets' | 'brands' | 'models' | 'renders' | 'settings';
export interface Toast { id: number; text: string; kind: 'ok' | 'bad' | 'info'; action?: { label: string; run: () => void } }
interface St {
  ready: boolean; failed?: string; settings: Settings; code: CodeProvider[]; video: VideoProvider[]; brands: Brand[]; styles: StyleDef[]; assets: Asset[]; projects: ProjectMeta[]; jobs: Job[];
  usage: { month: number; total: number; recent: any[] }; local: any; ffmpeg: boolean; version: string;
  page: Page; param?: string; project: Project | null; undo: Project[]; redo: Project[]; dirty: boolean; sel: string[]; time: number; playing: boolean; words: Record<string, Word[]>;
  docs: Docs; library: any; toasts: Toast[]; dialog: { name: string; props?: any } | null; jobsOpen: boolean;
}
export const useStore = create<St>(() => ({ ready: false, settings: {} as Settings, code: [], video: [], brands: [], styles: [], assets: [], projects: [], jobs: [], usage: { month: 0, total: 0, recent: [] }, local: null, ffmpeg: true, version: '', page: 'home', project: null, undo: [], redo: [], dirty: false, sel: [], time: 0, playing: false, words: {}, docs: { plans: [], campaigns: [], chats: [], boards: [] }, library: null, toasts: [], dialog: null, jobsOpen: false }));
const { setState: set, getState: get } = useStore;

/* ---------- talking to the app ---------- */
let tn = 0;
export function toast(text: string, kind: Toast['kind'] = 'info', action?: Toast['action']) { const id = ++tn; set((s) => ({ toasts: [...s.toasts.filter((t) => t.text !== text), { id, text, kind, action }].slice(-4) })); setTimeout(() => dropToast(id), kind === 'bad' ? 9000 : 5000); }
export const dropToast = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
export const raw = (n: string, a?: any) => window.studio.call(n, a);
const plain = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '\w+': (Error: )?/, '');
export async function call<T = any>(n: string, a?: any): Promise<T | undefined> { try { return await raw(n, a); } catch (e) { const m = plain(e); if (m === 'NEED_WHISPER') openDialog('whisper'); else toast(m, 'bad'); return undefined; } }
export const errorText = plain;
export const waitJob = (id: string) => raw('job.wait', { id }) as Promise<Job>;

export const openDialog = (name: string, props?: any) => set({ dialog: { name, props } }); export const closeDialog = () => set({ dialog: null });
export async function go(page: Page, param?: string) { if (get().project && !(page === 'code' || page === 'editor')) { await flush(); } set({ page, param, playing: false }); document.querySelector('main')?.scrollTo(0, 0); }

/* ---------- the open project ---------- */
let timer: any = null, saving: Promise<any> = Promise.resolve(), mergeKey = '', mergeAt = 0;
export async function openProject(id: string) { await flush(); const p = await call<Project>('project.get', { id }); if (!p) return; mergeKey = ''; set({ project: p, undo: [], redo: [], dirty: false, sel: [], time: 0, playing: false, page: p.kind === 'code' ? 'code' : 'editor', param: id }); loadWords(p); }
export async function closeProject() { await flush(); set({ project: null, undo: [], redo: [], sel: [], time: 0, playing: false, param: undefined }); }
/** Changes the project. Steps with the same key within a second become one undo step, so dragging a slider is one step. */
export function edit(f: (p: Project) => Project, key = '') {
  const s = get(), p = s.project; if (!p) return; if (p.building) { toast('Wait for the current job in this project to finish.', 'info'); return; }
  const n = f(p); if (n === p) return; const now = Date.now(), join = !!key && key === mergeKey && now - mergeAt < 1200; mergeKey = key; mergeAt = now;
  set({ project: n, dirty: true, redo: [], undo: join ? s.undo : [...s.undo, p].slice(-80) }); schedule();
}
function schedule() { clearTimeout(timer); timer = setTimeout(() => void flush(), 450); }
export function flush(): Promise<void> {
  clearTimeout(timer); const s = get(); if (!s.dirty || !s.project) return saving; const p = s.project; set({ dirty: false });
  saving = saving.then(() => raw('project.save', p)).catch((e) => { toast('Not saved: ' + plain(e), 'bad'); }); return saving;
}
export function undo() { const s = get(); if (!s.undo.length || !s.project || s.project.building) return; const p = s.undo[s.undo.length - 1]; mergeKey = ''; set({ project: keep(p, s.project), undo: s.undo.slice(0, -1), redo: [...s.redo, s.project], dirty: true, sel: [] }); schedule(); }
export function redo() { const s = get(); if (!s.redo.length || !s.project || s.project.building) return; const p = s.redo[s.redo.length - 1]; mergeKey = ''; set({ project: keep(p, s.project), redo: s.redo.slice(0, -1), undo: [...s.undo, s.project], dirty: true, sel: [] }); schedule(); }
/** Undo never rewinds the chat, the cost or the name. */
const keep = (to: Project, now: Project): Project => ({ ...to, chat: now.chat, cost: now.cost, name: now.name, fav: now.fav, folder: now.folder, thumb: now.thumb, building: undefined });
export async function loadWords(p: Project) { const ids = [...new Set(p.clips.map((c) => c.assetId).filter(Boolean) as string[])], as = get().assets, w = { ...get().words }; let ch = false; for (const i of ids) if (as.find((a) => a.id === i)?.transcript && !w[i]) { const t = await raw('asset.words', { id: i }).catch(() => null); if (t) { w[i] = t.words; ch = true; } } if (ch) set({ words: w }); }
/** Starts a job that works on the open project, after saving what is on screen. */
export async function run<T = Job>(name: string, args: any): Promise<T | undefined> { await flush(); return call<T>(name, args); }

/** Messages from the main process are copies, so content is compared, not identity. Repeats never add an undo step. */
const body = (p: Project) => JSON.stringify([p.clips, p.tracks, p.scenes, p.storyboard, p.width, p.height, p.fps, p.options, p.background]); const same = (a: Project, b: Project) => body(a) === body(b);

/* ---------- start ---------- */
export async function boot() {
  window.studio.on((ev, d) => {
    if (ev === 'job') { const old = get().jobs.find((j) => j.id === d.id); set((s) => ({ jobs: old ? s.jobs.map((j) => (j.id === d.id ? d : j)) : [d, ...s.jobs] })); if (old?.status === 'running' && d.status !== 'running') finished(d); }
    else if (ev === 'providers') set({ code: d.code, video: d.video }); else if (ev === 'closing') void flush(); else if (ev === 'notice') toast(String(d), 'bad');
    else if (ev === 'project') { const s = get(); if (s.project?.id === d.id) { const was = s.project!; set({ project: d, dirty: false, ...(same(was, d) || (was.building && d.building) ? {} : { undo: [...s.undo, was].slice(-80), redo: [] }) }); if (d.clips.length !== was.clips.length) loadWords(d); } }
    else if (ev === 'project-patch') { const s = get(); if (s.project?.id === d.id) set({ project: { ...s.project!, ...d.patch } }); }
    else if (ev === 'assets') { const p = get().project; set({ assets: d }); if (p) loadWords(p); }
    else if (ev === 'settings' || ev === 'brands' || ev === 'styles' || ev === 'projects' || ev === 'usage' || ev === 'jobs' || ev === 'docs' || ev === 'library' || ev === 'local') set({ [ev]: d } as any);
    else if (ev === 'ffmpeg') set({ ffmpeg: !!d });
  });
  try { const i = await raw('app.init'); const { providers, ...r } = i; set({ ...r, code: providers.code, video: providers.video, ready: true }); if (!i.settings.onboarded) openDialog('welcome'); } catch (e) { set({ failed: plain(e) }); }
}
function finished(j: Job) {
  if (j.status === 'failed') { if (j.error === 'NEED_WHISPER') openDialog('whisper'); else toast(j.error || 'That did not work.', 'bad'); return; } if (j.status !== 'done') return;
  if (j.kind === 'render') toast(`${j.title} is ready`, 'ok', { label: 'Show file', run: () => call('shell.show', { path: j.result?.path }) });
  else if (j.kind === 'download') { toast(`${j.title} is ready`, 'ok'); }
  else if (j.kind === 'studio' && j.projectId && get().project?.id !== j.projectId) toast(`${j.title} is ready`, 'ok', { label: 'Open', run: () => openProject(j.projectId!) });
  else if (j.kind === 'generate' && !['generate', 'shots', 'apps', 'remix'].includes(get().page)) toast(/still|touch/.test(j.meta?.mode) ? 'Your picture is ready' : 'Your generated video is ready', 'ok', { label: 'See it', run: () => go('generate') });
  if (j.kind === 'edit' && j.result?.notes?.length) toast(j.result.notes.join(' '), 'info');
}

/** Changes a plan, campaign, chat or board on screen at once and saves it. */
export function editDoc<K extends DocKind>(kind: K, id: string, f: (d: Docs[K][number]) => Docs[K][number]) { const l = get().docs[kind] as any[], d = l.find((x) => x.id === id); if (!d) return; const n = f(d); set((s) => ({ docs: { ...s.docs, [kind]: (s.docs[kind] as any[]).map((x) => (x.id === id ? n : x)) } })); void call('doc.save', { kind, doc: n }); }

/* ---------- lookups ---------- */
export const asset = (id?: string) => get().assets.find((a) => a.id === id);
export const codeOn = codeReady;
export const videoOn = (p: VideoProvider) => (p.needsKey ? !!p.hasKey : p.models.length > 0);
export const modelName = (r?: ModelRef | null, list: { id: string; name: string; models: { id: string; label?: string }[] }[] = get().code) => { if (!r) return ''; const p = list.find((x) => x.id === r.provider); return p?.models.find((m) => m.id === r.model)?.label || r.model.split('/').slice(-2).join('/'); };
export const money = (n: number) => (n <= 0 ? '$0' : n < 0.01 ? 'under $0.01' : '$' + n.toFixed(2));
export const bytes = (n: number) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
export const ago = (t: number) => { const s = (Date.now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 86400 * 7) return Math.floor(s / 86400) + ' d ago'; return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); };
export const tookTime = (ms: number) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
export const media = (id?: string) => (id ? `studio://media/asset/${id}` : ''); export const thumb = (a?: Asset) => (a ? (a.kind === 'image' ? media(a.id) : a.thumb ? `studio://media/thumb/${a.id}` : '') : '');
