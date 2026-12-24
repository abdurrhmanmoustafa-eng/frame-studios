import Anthropic from '@anthropic-ai/sdk'; import { nativeImage, net, powerMonitor } from 'electron';
import type { CodeModel, CodeProvider, Effort, ModelRef, ModelTest } from '../shared/types'; import { choose, usable, type Role } from '../shared/models';
import { addUsage, cliState, codeProvider, emit, getKey, getSettings, providers, saveCode, usageSummary } from './store'; import { askCli, CliError, cliModels } from './cli';

export interface Pic { data: Buffer; mime: 'image/jpeg' | 'image/png' | 'image/webp' }
export interface Msg { role: 'user' | 'assistant'; text: string; images?: Pic[]; pdf?: Buffer }
export interface Ask { system: string; messages: Msg[]; effort?: Effort; maxTokens?: number; signal?: AbortSignal; onText?: (full: string) => void; what: string; projectId?: string }
export interface Reply { text: string; cost: number; known: boolean; inT: number; outT: number; model: string; ms: number; served?: string; plan?: boolean }
export class ModelError extends Error { constructor(m: string, public status = 0) { super(m); } }

const root = (u: string) => u.replace(/\/+$/, '');
export const modelInfo = (r: ModelRef): CodeModel | undefined => codeProvider(r.provider).models.find((m) => m.id === r.model);
export const seesImages = (r: ModelRef) => { const m = modelInfo(r); return m?.tested ? m.tested.vision : m?.vision !== false; };
const canUse = (r?: ModelRef) => usable(providers().code, r);
export const label = (r: ModelRef) => modelInfo(r)?.label || r.model;
function headers(p: CodeProvider): Record<string, string> { const h: Record<string, string> = {}; for (const x of p.headers || []) if (x.k.trim()) h[x.k.trim()] = x.v; const k = getKey(p.id); if (k && p.kind === 'openai' && !Object.keys(h).some((q) => q.toLowerCase() === 'authorization')) h.Authorization = 'Bearer ' + k; return h; }
function claude(p: CodeProvider): Anthropic {
  const h = Object.fromEntries((p.headers || []).filter((x) => x.k.trim()).map((x) => [x.k.trim(), x.v])); const o = { maxRetries: 3, timeout: 20 * 60000, defaultHeaders: h };
  if (p.useSignIn && p.id === 'anthropic') return new Anthropic(o); const key = getKey(p.id); if (!key && p.id === 'anthropic') throw new ModelError('Add your Claude API key in Models first.'); return new Anthropic({ ...o, apiKey: key || 'none', authToken: null, baseURL: root(p.baseUrl).replace(/\/v1$/, '') });
}
export const pickModel = (role: Role, override?: ModelRef): ModelRef | null => choose(providers().code, getSettings(), role, override);
export function needModel(role: Role, o?: ModelRef): ModelRef { const m = pickModel(role, o); if (!m) throw new ModelError('Connect a coding model first. Open Models and connect a subscription, a key, a custom endpoint or a local model.'); return m; }
const small = (p: Pic, max = 1280): Pic => { const i = nativeImage.createFromBuffer(p.data), s = i.getSize(); if (!s.width || (Math.max(s.width, s.height) <= max && p.data.length < 1.5e6)) return p; const k = Math.min(1, max / Math.max(s.width, s.height)); return { data: i.resize({ width: Math.round(s.width * k), quality: 'best' }).toJPEG(86), mime: 'image/jpeg' }; };

/** A plan or an account that ran dry hands over to the backup model, when the person chose one. */
let told = 0; export async function ask(ref: ModelRef, q: Ask): Promise<Reply> {
  const { backup: b, effort } = getSettings(), spare = b && b.provider !== ref.provider && canUse(b) ? b : null; if (effort && effort !== 'auto' && q.what !== 'Model test') q = { ...q, effort };
  const swap = () => { if (Date.now() - told > 600000) { told = Date.now(); emit('notice', `${codeProvider(ref.provider).name} has reached its limit, so ${label(spare!)} is taking over for now.`); } return one(spare!, q); };
  if (spare && (cliState(ref.provider)?.full || 0) > Date.now()) return swap(); try { return await one(ref, q); } catch (e: any) { if (spare && !q.signal?.aborted && (e?.why === 'limit' || /no credit left/.test(e?.message || ''))) return swap(); throw e; }
}
/** Sleep cuts every open connection, and some services never notice. After waking, the request starts again once the network is back. */
async function awake<T>(q: Ask, f: (q: Ask) => Promise<T>): Promise<T> {
  for (let go = 0; ; go++) {
    if (q.signal?.aborted) throw new Error('Stopped'); const a = new AbortController(); let slept = false; const up = () => { slept = true; a.abort(); }, stop = () => a.abort(); q.signal?.addEventListener('abort', stop, { once: true }); powerMonitor.once('resume', up);
    try { return await f({ ...q, signal: a.signal }); } catch (e) { if (!slept || q.signal?.aborted || go >= 4) throw e; } finally { powerMonitor.off('resume', up); q.signal?.removeEventListener('abort', stop); }
    for (let i = 0; i < 40; i++) { await wait(i ? 1500 : 2500, q.signal); if (net.isOnline()) break; }
  }
}
async function one(ref: ModelRef, q: Ask): Promise<Reply> {
  const cap = getSettings().monthlyCap, plan = codeProvider(ref.provider).kind === 'cli' && !cliState(ref.provider)?.metered; if (cap > 0 && !plan && usageSummary().month >= cap) throw new ModelError(`You reached your monthly limit of $${cap}. Raise it in Settings to continue.`);
  const p = codeProvider(ref.provider), t0 = Date.now(); const r = await awake(q, (x) => (p.kind === 'cli' ? viaCli : p.kind === 'anthropic' ? askClaude : askOpenAI)(p, ref.model, x));
  const m = p.models.find((x) => x.id === ref.model); const known = plan || m?.inPrice != null || !!p.local || p.cli === 'claude'; const cost = r.cost ?? (r.inT * (m?.inPrice || 0) + r.outT * (m?.outPrice || 0)) / 1e6;
  addUsage({ what: q.what, model: label(ref), cost, inT: r.inT, outT: r.outT, projectId: q.projectId, ...(plan ? { plan } : {}) }); if (!r.text.trim()) throw new ModelError(`${label(ref)} sent back an empty answer. Try again or pick another model.`);
  return { text: r.text, cost, known, inT: r.inT, outT: r.outT, model: label(ref), ms: Date.now() - t0, served: r.served, plan };
}
async function viaCli(p: CodeProvider, model: string, q: Ask): Promise<Raw> { try { return await askCli(p, model, { ...q, messages: q.messages.map((m) => ({ ...m, images: m.images?.map((i) => small(i)) })) }).then((r) => ({ ...r, text: strip(r.text) })); } catch (e: any) { if (e instanceof CliError) throw Object.assign(new ModelError(e.message), { why: e.why }); throw e; } }
interface Raw { text: string; inT: number; outT: number; cost?: number; served?: string }
async function askClaude(p: CodeProvider, model: string, q: Ask): Promise<Raw> {
  const c = claude(p), first = p.id === 'anthropic'; const messages = q.messages.map((m) => ({ role: m.role, content: [...(m.pdf ? [{ type: 'document' as const, source: { type: 'base64' as const, media_type: 'application/pdf' as const, data: m.pdf.toString('base64') } }] : []), ...(m.images || []).map((i) => small(i)).map((i) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.mime, data: i.data.toString('base64') } })), { type: 'text' as const, text: m.text }] }));
  const old = /claude-(3|haiku-4|sonnet-4-5|opus-4-[015])|claude-(opus|sonnet)-4-2/.test(model); let plain = old, noFallback = !first || /haiku/.test(model) || old;
  for (let go = 0; ; go++) {
    let full = ''; try {
      const s = c.beta.messages.stream({ model, max_tokens: q.maxTokens || 32000, system: [{ type: 'text', text: q.system, cache_control: { type: 'ephemeral' } }], messages, ...(plain ? {} : { thinking: { type: 'adaptive' as const }, output_config: { effort: q.effort || 'medium' } }), ...(noFallback ? {} : { fallbacks: 'default' as const, betas: ['server-side-fallback-2026-07-01' as const] }) }, { signal: q.signal });
      s.on('text', (d) => { full += d; q.onText?.(full); }); const m = await s.finalMessage(); const text = m.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
      if (m.stop_reason === 'refusal') throw new ModelError('The model declined this request. Try wording the idea differently.'); if (m.stop_reason === 'max_tokens' && (q.maxTokens || 32000) < 64000) { q = { ...q, maxTokens: 64000 }; if (go < 2) continue; }
      const u = m.usage; return { text, inT: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1, outT: u.output_tokens || 0, served: m.model && m.model !== model ? m.model : undefined };
    } catch (e: any) {
      if (q.signal?.aborted) throw new Error('Stopped'); if (e instanceof ModelError) throw e; const msg = String(e?.error?.error?.message || e?.message || e);
      if (e?.status === 400 && go < 3 && /fallback|beta/i.test(msg) && !noFallback) { noFallback = true; continue; } if (e?.status === 400 && go < 3 && /thinking|effort|output_config/i.test(msg) && !plain) { plain = true; continue; }
      throw new ModelError(explain(e?.status || 0, msg, p.name), e?.status);
    }
  }
}
export function explain(st: number, msg: string, name: string): string { if (st === 401) return `${name} did not accept the key. Check it in Models.`; if (st === 402 || /credit balance|insufficient_quota|billing/i.test(msg)) return `${name} says this account has no credit left.`; if (st === 403) return `${name} refused access: ${msg.slice(0, 160)}`; if (st === 404) return `${name} does not have this model or address. ${msg.slice(0, 160)}`; if (st === 429) return `${name} is limiting requests right now. Wait a minute and try again.`; if (st >= 500) return `${name} is having trouble (${st}). Try again shortly.`; if (/fetch failed|ECONNREFUSED|ENOTFOUND|connection error/i.test(msg)) return `Could not reach ${name}. Check the address${/127\.0\.0\.1|localhost/.test(msg) ? ' and that the program is running' : ''}.`; return `${name}: ${msg.slice(0, 300)}`; }
const wait = (ms: number, s?: AbortSignal) => new Promise<void>((r, n) => { const t = setTimeout(r, ms); s?.addEventListener('abort', () => { clearTimeout(t); n(new Error('Stopped')); }, { once: true }); });
async function askOpenAI(p: CodeProvider, model: string, q: Ask): Promise<Raw> {
  let tokKey = p.id === 'openai' ? 'max_completion_tokens' : 'max_tokens', usageOpt = true, think = getSettings().effort !== 'auto' && q.effort && !p.local ? (q.effort === 'max' ? 'xhigh' : q.effort) : '', maxT: number | null = q.maxTokens || (p.local ? 8000 : 32000), images = true, stream = true;
  const msgs = () => [{ role: 'system', content: q.system }, ...q.messages.map((m) => { const parts: any[] = []; if (m.pdf) parts.push({ type: 'file', file: { filename: 'brand.pdf', file_data: 'data:application/pdf;base64,' + m.pdf.toString('base64') } }); if (images) for (const i of (m.images || []).map((x) => small(x, 1024))) parts.push({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data.toString('base64')}` } }); return { role: m.role, content: parts.length ? [...parts, { type: 'text', text: m.text }] : m.text }; })];
  for (let go = 0; ; go++) {
    const body: any = { model, messages: msgs(), stream }; if (maxT) body[tokKey] = maxT; if (think) body.reasoning_effort = think; if (stream && usageOpt) body.stream_options = { include_usage: true }; let res: Response;
    try { res = await fetch(root(p.baseUrl) + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', ...headers(p) }, body: JSON.stringify(body), signal: q.signal }); } catch (e: any) { if (q.signal?.aborted) throw new Error('Stopped'); if (go < 1) { await wait(1200, q.signal); continue; } throw new ModelError(explain(0, 'fetch failed ' + p.baseUrl, p.name)); }
    if (!res.ok) { const raw = await res.text(); let m = raw; try { const j = JSON.parse(raw); m = j.error?.message || j.message || (Array.isArray(j) ? j[0]?.error?.message : '') || raw; } catch { /* plain text */ }
      if ((res.status === 429 || res.status >= 500) && go < 3 && !/quota|credit/i.test(m)) { await wait(Math.min(20000, (+(res.headers.get('retry-after') || 0) || 2 ** go * 2) * 1000), q.signal); continue; }
      if ((res.status === 400 || res.status === 422) && go < 7) { if (/reasoning|effort/i.test(m) && think) { think = think === 'xhigh' ? 'high' : ''; continue; } if (/max_completion_tokens/i.test(m) && tokKey === 'max_tokens') { tokKey = 'max_completion_tokens'; continue; } if (/max_tokens|maximum.*tokens|max_completion/i.test(m) && maxT) { maxT = maxT > 8192 ? 8192 : null; continue; } if (/stream_options/i.test(m) && usageOpt) { usageOpt = false; continue; } if (/image|vision|multimodal|content.*(string|type)/i.test(m) && images && q.messages.some((x) => x.images?.length)) { images = false; continue; } if (/stream/i.test(m) && stream) { stream = false; continue; } }
      throw new ModelError(explain(res.status, m, p.name), res.status); }
    if (!stream || !/event-stream/.test(res.headers.get('content-type') || 'text/event-stream')) { const j: any = await res.json(); const t = j.choices?.[0]?.message?.content || ''; return { text: strip(typeof t === 'string' ? t : t.map((x: any) => x.text || '').join('')), inT: j.usage?.prompt_tokens || 0, outT: j.usage?.completion_tokens || 0, cost: j.usage?.cost }; }
    let full = '', buf = '', inT = 0, outT = 0, cost: number | undefined, fin = ''; const dec = new TextDecoder(); const rd = res.body!.getReader();
    for (;;) { let c; try { c = await rd.read(); } catch (e) { if (q.signal?.aborted) throw new Error('Stopped'); throw new ModelError(`${p.name} closed the connection before finishing.`); } if (c.done) break; buf += dec.decode(c.value, { stream: true }); const l = buf.split('\n'); buf = l.pop() || ''; for (const x of l) { if (!x.startsWith('data:')) continue; const d = x.slice(5).trim(); if (!d || d === '[DONE]') continue; let j: any; try { j = JSON.parse(d); } catch { continue; } if (j.error) throw new ModelError(explain(j.error.code || 0, j.error.message || 'error', p.name)); const ch = j.choices?.[0]; const t = ch?.delta?.content; if (t) { full += typeof t === 'string' ? t : t.map((y: any) => y.text || '').join(''); q.onText?.(strip(full)); } if (ch?.finish_reason) fin = ch.finish_reason; if (j.usage) { inT = j.usage.prompt_tokens || inT; outT = j.usage.completion_tokens || outT; if (typeof j.usage.cost === 'number') cost = j.usage.cost; } } }
    if (fin === 'length' && maxT && maxT < 64000 && go < 2 && !p.local) { maxT = 64000; continue; } if (!outT) { outT = Math.round(full.length / 3.6); inT = inT || Math.round((q.system.length + q.messages.reduce((a, m) => a + m.text.length, 0)) / 3.6); } return { text: strip(full), inT, outT, cost };
  }
}
const strip = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?<\/think>/, (m) => (m.includes('<think>') ? m : '')).replace(/<think>[\s\S]*$/, '');

/** Finds the JSON in a model's answer even when it is wrapped in words or fences. */
export function parseJson<T = any>(t: string): T {
  const tryIt = (s: string) => { try { return JSON.parse(s); } catch { try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1').replace(/[\u201c\u201d]/g, '"').replace(/^\s*\/\/.*$/gm, '')); } catch { return undefined; } } };
  const c = [t.trim(), ...[...t.matchAll(/```(?:json[^\n]*)?\s*\n?([\s\S]*?)```/g)].map((m) => m[1])]; for (const x of c) { const v = tryIt(x); if (v && typeof v === 'object') return v; }
  for (const [o, e] of [['{', '}'], ['[', ']']]) { for (let i = t.indexOf(o); i >= 0; i = t.indexOf(o, i + 1)) { let d = 0, str = false, esc = false; for (let j = i; j < t.length; j++) { const ch = t[j]; if (esc) { esc = false; continue; } if (ch === '\\') { esc = true; continue; } if (ch === '"') str = !str; if (str) continue; if (ch === o) d++; else if (ch === e && --d === 0) { const v = tryIt(t.slice(i, j + 1)); if (v && typeof v === 'object') return v; break; } } } }
  throw new ModelError('The model did not answer in the expected format.');
}
export async function askJson<T = any>(ref: ModelRef, q: Ask, check?: (v: any) => string | null): Promise<{ value: T; reply: Reply }> {
  let r = await ask(ref, q), cost = r.cost; for (let i = 0; ; i++) { let why = ''; try { const v = parseJson<T>(r.text); why = check?.(v) || ''; if (!why) return { value: v, reply: { ...r, cost } }; } catch (e: any) { why = e.message; } if (i >= 1) throw new ModelError(`${r.model} could not produce a usable answer (${why}). Try again or pick another model.`); r = await ask(ref, { ...q, messages: [...q.messages, { role: 'assistant', text: r.text.slice(0, 20000) }, { role: 'user', text: `That could not be used: ${why} Reply again with only the corrected JSON, nothing else.` }] }); cost += r.cost; }
}

/* ---------- models and tests ---------- */
const JUNK = /embed|whisper|tts|dall-e|moderation|image|audio|realtime|transcri|rerank|speech|babbage|davinci|sora|veo|imagen|guard/i;
export async function fetchModels(pid: string): Promise<CodeModel[]> {
  const p = codeProvider(pid); if (p.kind === 'cli') return cliModels(p); let list: CodeModel[] = [];
  if (p.kind === 'anthropic') { try { for await (const m of claude(p).models.list({ limit: 100 })) { const o = p.models.find((x) => x.id === m.id); list.push({ id: m.id, label: m.display_name, vision: true, inPrice: o?.inPrice, outPrice: o?.outPrice, tested: o?.tested }); } } catch (e: any) { throw new ModelError(explain(e?.status || 0, String(e?.error?.error?.message || e?.message), p.name)); } }
  else { let r: Response; try { r = await fetch(root(p.baseUrl) + '/models', { headers: headers(p), signal: AbortSignal.timeout(15000) }); } catch { throw new ModelError(p.local ? `${p.name} is not running at ${p.baseUrl}. Start it, then refresh.` : explain(0, 'fetch failed', p.name)); } if (!r.ok) throw new ModelError(r.status === 404 ? `${p.name} has no model list. Type the model names instead.` : explain(r.status, (await r.text()).slice(0, 200), p.name)); const j: any = await r.json(); const a: any[] = j.data || j.models || (Array.isArray(j) ? j : []);
    list = a.map((m) => { const mid = String(m.id || m.name || '').replace(/^models\//, ''), o = p.models.find((x) => x.id === mid), mod = m.architecture?.input_modalities; return { id: mid, label: o?.label || (m.name && m.name !== m.id ? m.name : undefined), vision: mod ? mod.includes('image') : o?.vision, inPrice: m.pricing ? +m.pricing.prompt * 1e6 : (o?.inPrice ?? (p.local ? 0 : undefined)), outPrice: m.pricing ? +m.pricing.completion * 1e6 : (o?.outPrice ?? (p.local ? 0 : undefined)), tested: o?.tested }; }).filter((m) => m.id && !JUNK.test(m.id)); }
  if (!list.length) throw new ModelError(`${p.name} returned no models.`); const typed = p.models.filter((m) => !list.some((x) => x.id === m.id)); saveCode({ ...p, models: [...list, ...(p.builtin && p.kind === 'anthropic' ? [] : typed)] }); return codeProvider(pid).models;
}
export async function testModel(ref: ModelRef): Promise<ModelTest> {
  const t: ModelTest = { at: Date.now(), text: false, vision: false, stream: false, ms: 0 }; let n = 0; const t0 = Date.now();
  try { const r = await ask(ref, { system: 'Follow the instruction exactly.', messages: [{ role: 'user', text: 'Reply with the single word: ready' }], maxTokens: 2000, effort: 'low', what: 'Model test', onText: () => n++ }); t.text = /ready/i.test(r.text); t.stream = n > 0; t.ms = Date.now() - t0; if (!t.text) t.error = 'It answered, but did not follow a simple instruction.'; } catch (e: any) { t.error = e.message; }
  if (t.text) { try { const b = Buffer.alloc(96 * 96 * 4); for (let i = 0; i < b.length; i += 4) { b[i] = 20; b[i + 1] = 30; b[i + 2] = 230; b[i + 3] = 255; } const png = nativeImage.createFromBitmap(b, { width: 96, height: 96 }).toPNG(); const r = await ask(ref, { system: 'Answer in one word.', messages: [{ role: 'user', text: 'What colour is this picture?', images: [{ data: png, mime: 'image/png' }] }], maxTokens: 2000, effort: 'low', what: 'Model test' }); t.vision = /red|scarlet|crimson/i.test(r.text); } catch { t.vision = false; } }
  const p = codeProvider(ref.provider); saveCode({ ...p, models: p.models.some((m) => m.id === ref.model) ? p.models.map((m) => (m.id === ref.model ? { ...m, tested: t, vision: t.text ? t.vision : m.vision } : m)) : [...p.models, { id: ref.model, tested: t, vision: t.vision }] }); return t;
}
