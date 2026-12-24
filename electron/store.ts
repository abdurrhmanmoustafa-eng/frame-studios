import { app, safeStorage } from 'electron';
import fs from 'node:fs'; import path from 'node:path'; import { randomBytes } from 'node:crypto';
import type { Asset, Brand, CliState, CodeProvider, Job, Project, ProjectMeta, Settings, StyleDef, Transcript, VideoProvider } from '../shared/types';
import { duration } from '../shared/timeline';
import { DEFAULT_STYLE, OLD_STYLES, STYLES } from '../shared/styles';

export const DATA = process.env.FS_DATA_DIR || path.join(app.getPath('userData'), 'data');
export const dir = (...p: string[]) => { const d = path.join(DATA, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
export const file = (...p: string[]) => { const f = path.join(DATA, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
export const id = (p = '') => p + randomBytes(6).toString('hex');
export function readJson<T>(f: string, d: T): T { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { try { return JSON.parse(fs.readFileSync(f + '.bak', 'utf8')); } catch { return d; } } }
export function writeJson(f: string, v: unknown) {
  fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(t, JSON.stringify(v)); if (fs.existsSync(f)) { try { fs.copyFileSync(f, f + '.bak'); } catch { /* backup is best effort */ } } fs.renameSync(t, f);
}
type Listener = (ev: string, data: any) => void; const ls = new Set<Listener>();
export const onEvent = (l: Listener) => { ls.add(l); return () => ls.delete(l); };
export const emit = (ev: string, data: any) => ls.forEach((l) => l(ev, data));

/* settings */
const SET = file('settings.json');
const defaults = (): Settings => ({ theme: 'dark', exportDir: path.join(app.getPath('videos'), 'Frame Studios'), roles: {}, quality: 'standard', spendCap: 2, monthlyCap: 50, gpuExport: false, captureWorkers: 3, ffmpegPath: '', whisperModel: '', voice: { engine: 'windows', voice: '' }, onboarded: false, cacheLimitGB: 3, localDir: '', libraryDir: '', reviewRounds: 2, video: {}, stars: [], recent: [], effort: 'auto' });
let settings: Settings = { ...defaults(), ...readJson<Partial<Settings>>(SET, {}) };
export const getSettings = () => settings;
export function setSettings(p: Partial<Settings>) { settings = { ...settings, ...p }; writeJson(SET, settings); emit('settings', settings); return settings; }

/* keys: encrypted for this Windows account, never sent to the window */
const KEYS = file('keys.json'); let keys = readJson<Record<string, string>>(KEYS, {});
export function setKey(k: string, v: string) { if (!v) delete keys[k]; else { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not encrypt the key, so it was not saved.'); keys[k] = safeStorage.encryptString(v).toString('base64'); } writeJson(KEYS, keys); try { fs.rmSync(KEYS + '.bak', { force: true }); } catch { /* fine */ } }
export function getKey(k: string): string { const v = keys[k]; if (!v) return ''; try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return ''; } }
export const hasKey = (k: string) => !!keys[k];

/* providers */
const m = (mid: string, label: string, i: number, o: number, vision = true) => ({ id: mid, label, inPrice: i, outPrice: o, vision });
const CODE: CodeProvider[] = [
  { id: 'anthropic', name: 'Claude', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', headers: [], builtin: true, needsKey: true, keyUrl: 'https://platform.claude.com/settings/keys', models: [m('claude-opus-5-6', 'Claude Opus 5.6', 4, 20), m('claude-sonnet-5-6', 'Claude Sonnet 5.6', 2, 10), m('claude-haiku-5-5', 'Claude Haiku 5.5', 0.1, 0.5), m('claude-fable-5-2', 'Claude Fable 5.2', 8, 40)] },
  ...([['claude', 'Claude Code'], ['codex', 'Codex'], ['copilot', 'GitHub Copilot'], ['grok', 'Grok']] as const).map(([cli, name]): CodeProvider => ({ id: 'sub-' + cli, name, kind: 'cli', cli, baseUrl: '', headers: [], builtin: true, models: [] })),
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', headers: [], builtin: true, needsKey: true, keyUrl: 'https://platform.openai.com/api-keys', models: [] },
  { id: 'gemini', name: 'Google Gemini', kind: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', headers: [], builtin: true, needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', models: [] },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', headers: [], builtin: true, needsKey: true, keyUrl: 'https://openrouter.ai/keys', models: [] },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', headers: [], builtin: true, needsKey: true, keyUrl: 'https://platform.deepseek.com/api_keys', models: [] },
  { id: 'qwen', name: 'Qwen', kind: 'openai', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', headers: [], builtin: true, needsKey: true, keyUrl: 'https://bailian.console.alibabacloud.com/', models: [] },
  { id: 'ollama', name: 'Ollama', kind: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', headers: [], builtin: true, local: true, models: [] },
  { id: 'lmstudio', name: 'LM Studio', kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', headers: [], builtin: true, local: true, models: [] },
  { id: 'llamacpp', name: 'llama.cpp', kind: 'openai', baseUrl: 'http://127.0.0.1:8080/v1', headers: [], builtin: true, local: true, models: [] },
];
const VIDEO: VideoProvider[] = [
  { id: 'fal', name: 'fal', kind: 'fal', baseUrl: 'https://queue.fal.run', builtin: true, needsKey: true, keyUrl: 'https://fal.ai/dashboard/keys', models: [] },
  { id: 'replicate', name: 'Replicate', kind: 'replicate', baseUrl: 'https://api.replicate.com/v1', builtin: true, needsKey: true, keyUrl: 'https://replicate.com/account/api-tokens', models: [] },
  { id: 'runway', name: 'Runway', kind: 'runway', baseUrl: 'https://api.dev.runwayml.com/v1', builtin: true, needsKey: true, keyUrl: 'https://dev.runwayml.com/', models: [{ id: 'gen4.5', label: 'Gen-4.5', modes: ['text', 'image'] }, { id: 'gen4_turbo', label: 'Gen-4 Turbo', modes: ['image'] }, { id: 'veo3.1', label: 'Veo 3.1', modes: ['text', 'image'] }, { id: 'veo3.1_fast', label: 'Veo 3.1 Fast', modes: ['text', 'image'] }, { id: 'aleph2', label: 'Aleph 2 (edit a video)', modes: ['video'] }] },
  { id: 'luma', name: 'Luma', kind: 'luma', baseUrl: 'https://api.lumalabs.ai/dream-machine/v1', builtin: true, needsKey: true, keyUrl: 'https://lumalabs.ai/dream-machine/api/keys', models: [{ id: 'ray-2', label: 'Ray 2', modes: ['text', 'image'] }, { id: 'ray-flash-2', label: 'Ray 2 Flash', modes: ['text', 'image'] }] },
  { id: 'local', name: 'This computer', kind: 'local', baseUrl: '', builtin: true, models: [] },
  { id: 'comfy', name: 'ComfyUI', kind: 'comfy', baseUrl: 'http://127.0.0.1:8188', builtin: true, models: [], workflows: [] },
];
const PROV = file('providers.json');
interface ProvFile { code: CodeProvider[]; video: VideoProvider[] }
function merge<T extends { id: string }>(base: T[], saved: T[]): T[] { const o = base.map((b) => { const s = saved.find((x) => x.id === b.id) as any; if (!s) return b; const r: any = { ...b, ...s, keyUrl: (b as any).keyUrl, name: b['name' as keyof T], kind: (b as any).kind }; if (!s.models?.length) r.models = (b as any).models; return r as T; }); return [...o, ...saved.filter((s) => !base.some((b) => b.id === s.id))]; }
const pf = readJson<ProvFile>(PROV, { code: [], video: [] });
let code = merge(CODE, pf.code), video = merge(VIDEO, pf.video);
const saveProv = () => { writeJson(PROV, { code, video }); emit('providers', providers()); };
/** Header values can hold tokens, so they are kept with the encrypted keys. The provider file only has their names. */
const full = (p: CodeProvider): CodeProvider => { const h = getKey('h:' + p.id); if (!h) return p; try { return { ...p, headers: JSON.parse(h) }; } catch { return p; } };
const seal = <P extends { id: string }>(p: P): P => { const { hasKey: _h, key: _k, state: _s, ...q } = p as any; if (Array.isArray(q.headers)) { setKey('h:' + q.id, q.headers.length ? JSON.stringify(q.headers) : ''); q.headers = q.headers.map((x: any) => ({ k: x.k, v: '' })); } return q; };
/* What was last seen about each subscription program. Kept in memory only and checked again after a restart. */
const seen = new Map<string, CliState>(); export const cliState = (i: string) => seen.get(i); export function setCliState(i: string, s: Partial<CliState>) { seen.set(i, { found: false, at: Date.now(), ...seen.get(i), ...s }); emit('providers', providers()); }
export const providers = () => ({ code: code.map(full).map((p) => ({ ...p, hasKey: hasKey(p.id), ...(p.kind === 'cli' ? { state: seen.get(p.id) } : {}) })), video: video.map((p) => ({ ...p, hasKey: hasKey('v:' + p.id) })) });
export const codeProvider = (i: string) => { const p = code.find((x) => x.id === i); if (!p) throw new Error('That model connection no longer exists. Pick another in Models.'); return full(p); };
export const videoProvider = (i: string) => { const p = video.find((x) => x.id === i); if (!p) throw new Error('That video connection no longer exists. Pick another in Models.'); return p; };
export function saveCode(p: CodeProvider) { const q = seal(p); code = code.some((x) => x.id === p.id) ? code.map((x) => (x.id === p.id ? { ...x, ...q } : x)) : [...code, q]; saveProv(); }
export function saveVideo(p: VideoProvider) { const q = seal(p); video = video.some((x) => x.id === p.id) ? video.map((x) => (x.id === p.id ? { ...x, ...q } : x)) : [...video, q]; saveProv(); }
export function removeProvider(kind: 'code' | 'video', i: string) { if (kind === 'code') { code = code.filter((x) => x.id !== i || x.builtin); setKey(i, ''); setKey('h:' + i, ''); } else { video = video.filter((x) => x.id !== i || x.builtin); setKey('v:' + i, ''); } saveProv(); }
export const keyChanged = () => emit('providers', providers());

/* brands */
const BR = file('brands.json'); let brands = readJson<Brand[]>(BR, []);
export const getBrands = () => brands; export const getBrand = (i?: string) => brands.find((b) => b.id === i);
export function saveBrand(b: Brand) { b = { ...b, updatedAt: Date.now() }; brands = brands.some((x) => x.id === b.id) ? brands.map((x) => (x.id === b.id ? b : x)) : [b, ...brands]; writeJson(BR, brands); emit('brands', brands); return b; }
export function deleteBrand(i: string) { brands = brands.filter((b) => b.id !== i); writeJson(BR, brands); fs.rmSync(path.join(DATA, 'brands', i), { recursive: true, force: true }); emit('brands', brands); }

/* custom styles */
const ST = file('styles.json'); let custom = readJson<StyleDef[]>(ST, []);
export const allStyles = () => [...custom, ...STYLES]; export const styleBy = (i: string) => allStyles().find((s) => s.id === i) || STYLES.find((s) => s.id === OLD_STYLES[i]) || STYLES.find((s) => s.id === DEFAULT_STYLE)!;
export function saveStyle(s: StyleDef) { custom = [s, ...custom.filter((x) => x.id !== s.id)]; writeJson(ST, custom); emit('styles', allStyles()); }
export function deleteStyle(i: string) { custom = custom.filter((x) => x.id !== i); writeJson(ST, custom); emit('styles', allStyles()); }

/* assets */
const AS = file('assets.json'); let assets = readJson<Asset[]>(AS, []);
let asT: NodeJS.Timeout | null = null; const flushAssets = () => { if (asT) clearTimeout(asT); asT = null; writeJson(AS, assets); };
const touch = () => { if (!asT) asT = setTimeout(flushAssets, 150); emit('assets', assets); };
export const getAssets = () => assets; export const getAsset = (i?: string) => assets.find((a) => a.id === i);
export function putAsset(a: Asset) { assets = assets.some((x) => x.id === a.id) ? assets.map((x) => (x.id === a.id ? a : x)) : [a, ...assets]; touch(); return a; }
export function removeAssets(ids: string[]) { const s = new Set(ids); for (const a of assets.filter((x) => s.has(x.id))) { const own = path.resolve(a.path).startsWith(path.resolve(DATA) + path.sep); for (const f of [own ? a.path : '', a.thumb, a.proxy, path.join(DATA, 'transcripts', a.id + '.json'), path.join(DATA, 'peaks', a.id + '.json')]) if (f && path.resolve(f).startsWith(path.resolve(DATA) + path.sep)) fs.rmSync(f, { force: true }); } /* only ever the app's own copies */ assets = assets.filter((x) => !s.has(x.id)); touch(); }
export const getTranscript = (i: string): Transcript | null => readJson<Transcript | null>(path.join(DATA, 'transcripts', i + '.json'), null);
export const saveTranscript = (i: string, t: Transcript) => { writeJson(file('transcripts', i + '.json'), t); const a = getAsset(i); if (a) putAsset({ ...a, transcript: true }); };

/* projects */
const IX = file('projects', 'index.json'); let index = readJson<ProjectMeta[]>(IX, []); const cache = new Map<string, Project>();
const pfile = (i: string) => { if (!/^[a-z0-9]+$/i.test(i)) throw new Error('Bad project id'); return file('projects', i, 'project.json'); };
export const listProjects = () => index;
export function getProject(i: string): Project { const c = cache.get(i); if (c) return c; const p = readJson<Project | null>(pfile(i), null); if (!p) throw new Error('This project could not be opened.'); if (p.building) p.building = undefined; const now = (s: string) => OLD_STYLES[s] || s; if (p.options?.style) p.options.style = now(p.options.style); for (const s of Object.values(p.scenes || {})) if (s.kit?.style) s.kit.style = now(s.kit.style); cache.set(i, p); return p; }
export function putProject(p: Project, quiet = false): Project {
  p = { ...p, rev: (p.rev || 0) + 1, updatedAt: Date.now() }; cache.set(p.id, p); writeJson(pfile(p.id), p);
  const meta: ProjectMeta = { id: p.id, name: p.name, kind: p.kind, updatedAt: p.updatedAt, createdAt: p.createdAt, width: p.width, height: p.height, duration: duration(p), thumb: p.thumb, fav: p.fav, folder: p.folder, scenes: Object.keys(p.scenes).length, cost: p.cost };
  index = [meta, ...index.filter((x) => x.id !== p.id)]; writeJson(IX, index); emit('projects', index); if (!quiet) emit('project', p); return p;
}
/** Changes that do not touch the timeline, so the window can keep its own unsaved edits. */
export function patchProject(i: string, x: Partial<Project>) { const p = putProject({ ...getProject(i), ...x }, true); emit('project-patch', { id: i, patch: x }); return p; }
export const updateProject = (i: string, f: (p: Project) => Project) => putProject(f(getProject(i)));
export function deleteProject(i: string) { cache.delete(i); index = index.filter((x) => x.id !== i); writeJson(IX, index); pfile(i); fs.rmSync(path.join(DATA, 'projects', i), { recursive: true, force: true }); emit('projects', index); }

/* spend ledger */
const US = file('usage.json'); let usage = readJson<{ at: number; what: string; model: string; cost: number; inT?: number; outT?: number; projectId?: string; plan?: boolean }[]>(US, []);
export function addUsage(u: Omit<(typeof usage)[number], 'at'>) { usage.push({ at: Date.now(), ...u }); if (usage.length > 5000) usage = usage.slice(-4000); writeJson(US, usage); emit('usage', usageSummary()); }
export function usageSummary() { const d = new Date(); const s = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); const mo = usage.filter((x) => x.at >= s); return { month: mo.reduce((a, b) => a + b.cost, 0), total: usage.reduce((a, b) => a + b.cost, 0), recent: usage.slice(-60).reverse() }; }

/* jobs */
const JB = file('jobs.json'); let jobs = readJson<Job[]>(JB, []).map((j) => (j.status === 'running' || j.status === 'queued' ? { ...j, status: 'failed' as const, error: 'The app closed before this finished.' } : j));
let jT: NodeJS.Timeout | null = null; const saveJobs = () => { if (!jT) jT = setTimeout(() => { jT = null; writeJson(JB, jobs.slice(0, 200)); }, 400); };
export const getJobs = () => jobs; const ctl = new Map<string, AbortController>();
export interface JobCtx { job: Job; signal: AbortSignal; step: (text: string, progress?: number) => void; progress: (p: number) => void; cost: (c: number) => void; set: (p: Partial<Job>) => void }
export function startJob(kind: Job['kind'], title: string, run: (c: JobCtx) => Promise<any>, extra: Partial<Job> = {}): Job {
  const job: Job = { id: id('j'), kind, title, status: 'running', progress: 0, step: 'Starting', log: [], cost: 0, createdAt: Date.now(), startedAt: Date.now(), ...extra };
  jobs = [job, ...jobs]; const ac = new AbortController(); ctl.set(job.id, ac); let last = 0;
  const push = (force = true) => { const n = Date.now(); if (!force && n - last < 120) return; last = n; jobs = jobs.map((j) => (j.id === job.id ? { ...job, log: [...job.log] } : j)); emit('job', { ...job }); saveJobs(); };
  const c: JobCtx = { job, signal: ac.signal, step: (t, p) => { job.step = t; job.log.push({ at: Date.now(), text: t }); if (job.log.length > 200) job.log.shift(); if (p != null) job.progress = p; push(); }, progress: (p) => { job.progress = Math.max(0, Math.min(1, p)); push(false); }, cost: (x) => { job.cost += x; push(false); }, set: (p) => { Object.assign(job, p); push(); } };
  push();
  waits.set(job.id, run(c).then((r) => { job.status = 'done'; job.progress = 1; job.result = r; job.step = 'Done'; }, (e) => { job.status = ac.signal.aborted ? 'cancelled' : 'failed'; job.error = ac.signal.aborted ? 'Stopped' : friendly(e); job.step = job.error; if (!ac.signal.aborted) console.error('[job]', kind, e); }).then(() => { job.endedAt = Date.now(); ctl.delete(job.id); push(); return job; }));
  return job;
}
const waits = new Map<string, Promise<Job>>();
export const waitJob = (i: string) => waits.get(i) || Promise.resolve(jobs.find((j) => j.id === i)!);
export const cancelJob = (i: string) => ctl.get(i)?.abort();
export const clearJobs = () => { jobs = jobs.filter((j) => j.status === 'running'); saveJobs(); emit('jobs', jobs); };
export const activeJobs = () => ctl.size;
export function friendly(e: any): string { const s = String(e?.message || e || 'Something went wrong'); if (/ENOSPC/.test(s)) return 'The disk is full. Free some space and try again.'; if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/.test(s + (e?.cause?.code || ''))) return 'Could not connect. Check the address and your internet connection.'; return s.slice(0, 600); }
export function flush() { flushAssets(); if (jT) { clearTimeout(jT); jT = null; } writeJson(JB, jobs.slice(0, 200)); }
