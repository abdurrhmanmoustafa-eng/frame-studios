/* Subscriptions. The app starts the official program that already lives on this computer (Claude Code, Codex, GitHub Copilot, Grok or
   another tool that speaks the open Agent Client Protocol) and reads its answer. Signing in happens inside that program. This file never
   reads, copies or stores a login, and it runs every program in an empty folder with its tools turned off, so it can only write text. */
import { app } from 'electron'; import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import type { CliKind, CliState, CodeModel, CodeProvider } from '../shared/types';
import { cliState, codeProvider, dir, id as newId, providers, saveCode, setCliState } from './store';

export interface CliAsk { system: string; messages: { role: 'user' | 'assistant'; text: string; images?: { data: Buffer; mime: string }[]; pdf?: Buffer }[]; effort?: string; signal?: AbortSignal; onText?: (full: string) => void }
export interface CliReply { text: string; inT: number; outT: number; cost: number; served?: string }
/** Why a program could not answer. The kind decides what the app does next. */
export class CliError extends Error { constructor(m: string, public why: 'missing' | 'signin' | 'limit' | 'stall' | 'other' = 'other') { super(m); } }

const win = process.platform === 'win32', empty = () => dir('cli', 'empty');
const TOOLS: Record<Exclude<CliKind, 'acp'>, { exe: string; login: string[]; get: string; use: string; run?: string[] }> = {
  claude: { exe: 'claude', login: ['auth', 'login'], get: 'https://code.claude.com/docs/en/setup', use: 'https://claude.ai/settings/usage' },
  codex: { exe: 'codex', login: ['login'], get: 'https://developers.openai.com/codex/cli', use: 'https://chatgpt.com/codex/settings/usage' },
  copilot: { exe: 'copilot', login: ['login'], get: 'https://docs.github.com/en/copilot/how-tos/copilot-cli', use: 'https://github.com/settings/copilot', run: ['--acp', '--stdio', '--no-auto-update', '--disable-builtin-mcps', '--no-custom-instructions', '--deny-tool=shell,write,read,url,memory'] },
  grok: { exe: 'grok', login: ['login'], get: 'https://docs.x.ai/build/overview', use: 'https://grok.com/', run: ['--no-auto-update', 'agent', 'stdio'] },
};
export const link = (p: CodeProvider, what: 'get' | 'use') => (p.cli && p.cli !== 'acp' ? TOOLS[p.cli][what] : 'https://agentclientprotocol.com/get-started/agents');

/* ---------- finding and starting programs ---------- */
const split = (s: string) => [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
function places(): string[] {
  if (process.env.FS_CLI_PATH) return [process.env.FS_CLI_PATH]; const h = app.getPath('home'), e = process.env, l = e.LOCALAPPDATA || '', r = e.APPDATA || '';
  return [...(e.PATH || '').split(path.delimiter), path.join(h, '.local', 'bin'), path.join(l, 'Programs', 'OpenAI', 'Codex', 'bin'), path.join(r, 'npm'), path.join(l, 'Microsoft', 'WinGet', 'Links'), path.join(h, '.grok', 'bin'), path.join(h, '.bun', 'bin'), path.join(l, 'pnpm'), '/opt/homebrew/bin', '/usr/local/bin'].filter((x) => x && path.isAbsolute(x));
}
function locate(name: string): string | null {
  const ext = win ? ['.exe', '.cmd', '.bat'] : [''], is = (f: string) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
  if (path.isAbsolute(name)) return is(name) ? name : ext.map((x) => name + x).find(is) || null; if (/[\\/]/.test(name)) return null;
  for (const d of places()) for (const x of ext) { const f = path.join(d, name.toLowerCase().endsWith(x) && x ? name : name + x); if (is(f)) return f; } return null;
}
interface Prog { file: string; args: string[] }
/** The program behind a connection, plus the fixed part of its command line. */
function prog(p: CodeProvider): Prog | null { const c = p.command?.trim() ? split(p.command) : [], t = p.cli && p.cli !== 'acp' ? TOOLS[p.cli] : null; const f = locate(c[0] || t?.exe || ''); return f ? { file: f, args: t ? [] : c.slice(1) } : null; }
/** A program started from inside another Claude Code session would think it belongs to it. Everything the person set on purpose stays. */
function env(): NodeJS.ProcessEnv { const o: NodeJS.ProcessEnv = {}; for (const [k, v] of Object.entries(process.env)) if (!(/^CLAUDECODE$|^CLAUDE_/i.test(k) && !/^CLAUDE_(CONFIG_DIR|CODE_(GIT_BASH_PATH|OAUTH_TOKEN|USE_\w+))$/i.test(k)) && !/^ELECTRON_|^FS_/.test(k)) o[k] = v; return o; }
const quote = (a: string) => (a && /^[\w.:\\/=@+[\]-]+$/.test(a) ? a : `"${a.replace(/["%\r\n]/g, '')}"`);
const live = new Set<ChildProcess>();
function start(file: string, args: string[]): ChildProcess {
  const sh = /\.(cmd|bat)$/i.test(file), o = { cwd: empty(), env: env(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'] };
  const c = sh ? spawn([`"${file}"`, ...args.map((a) => quote(a))].join(' '), { ...o, shell: true }) : spawn(file, args, o); (c as any).tree = sh; live.add(c); c.on('close', () => live.delete(c)); c.on('error', () => live.delete(c)); c.stdin!.on('error', () => { /* it closed early; the exit says why */ }); return c;
}
/** Programs started through a script leave a child behind unless the whole tree is ended. */
function end(c: ChildProcess, now = false) { if (c.exitCode != null || !c.pid) return; if (win && (c as any).tree) { const a = ['/pid', String(c.pid), '/T', '/F']; if (now) spawnSync('taskkill', a, { windowsHide: true, timeout: 3000 }); else execFile('taskkill', a, { windowsHide: true }, () => c.kill()); } else c.kill(); }
export const endAll = () => live.forEach((c) => end(c, true));
function quick(g: Prog, args: string[], ms = 15000): Promise<{ code: number; out: string }> { return new Promise((r) => { let c: ChildProcess, out = ''; try { c = start(g.file, args); } catch (e: any) { return r({ code: -1, out: String(e.message) }); } const t = setTimeout(() => end(c), ms); c.stdout!.on('data', (d) => (out += d)); c.stderr!.on('data', (d) => (out += d)); c.on('error', (e) => { clearTimeout(t); r({ code: -1, out: e.message }); }); c.on('close', (code) => { clearTimeout(t); r({ code: code ?? -1, out }); }); c.stdin!.end(); }); }

/** How long a program may stay silent. Thinking can take minutes, but once words arrive a long gap means the line is dead. */
const QUIET = +(process.env.FS_CLI_QUIET || 0), patience = () => ({ ms: QUIET || 600000, talking() { this.ms = QUIET || 120000; } });
/** Reads one JSON message per line. Resolves when the program closes, rejects when it is stopped or stays silent too long. */
function lines(c: ChildProcess, on: (j: any) => void, signal?: AbortSignal, quiet = patience()): Promise<{ code: number; err: string }> {
  return new Promise((res, rej) => {
    let buf = '', err = '', done = false, t: NodeJS.Timeout; const fin = (f: () => void) => { if (done) return; done = true; clearTimeout(t); signal?.removeEventListener('abort', stop); f(); }, stop = () => { end(c); fin(() => rej(new Error('Stopped'))); }, alive = () => { clearTimeout(t); t = setTimeout(() => { end(c); fin(() => rej(new CliError('It stopped answering, so the app gave up waiting. Try again.', 'stall'))); }, quiet.ms); }; alive();
    if (signal?.aborted) return stop(); signal?.addEventListener('abort', stop, { once: true });
    const eat = (x: string) => { const s = x.trim(); if (!s) return; if (s[0] !== '{') { err += s + '\n'; return; } let j: any; try { j = JSON.parse(s); } catch { return; } try { on(j); } catch (e) { end(c); fin(() => rej(e)); } };
    c.stdout!.setEncoding('utf8'); c.stdout!.on('data', (d: string) => { alive(); buf += d; const l = buf.split('\n'); buf = l.pop() || ''; l.forEach(eat); }); c.stderr!.setEncoding('utf8'); c.stderr!.on('data', (d: string) => { alive(); err = (err + d).slice(-6000); });
    c.on('error', (e) => fin(() => rej(new CliError(`It could not be started: ${e.message}`)))); c.on('close', (code) => { eat(buf); fin(() => res({ code: code ?? -1, err: err.replace(/\u001b\[[\d;]*m/g, '').trim() })); });
  });
}

/* ---------- two at a time ---------- */
/* These plans are meant for one person's ordinary use, so the app never runs more than two requests on one of them at once. */
const running = new Map<string, number>(), queue = new Map<string, (() => void)[]>();
async function turn<T>(k: string, signal: AbortSignal | undefined, f: () => Promise<T>): Promise<T> {
  if ((running.get(k) || 0) >= 2) await new Promise<void>((r, n) => { const q = queue.get(k) || []; queue.set(k, q); const go = () => { signal?.removeEventListener('abort', no); r(); }, no = () => { const i = q.indexOf(go); if (i >= 0) q.splice(i, 1); n(new Error('Stopped')); }; q.push(go); signal?.addEventListener('abort', no, { once: true }); }); else running.set(k, (running.get(k) || 0) + 1);
  try { if (signal?.aborted) throw new Error('Stopped'); return await f(); } finally { const nx = queue.get(k)?.shift(); if (nx) nx(); else running.set(k, (running.get(k) || 1) - 1); }
}

/* ---------- asking ---------- */
const ORDER = ['low', 'medium', 'high', 'xhigh', 'max'];
const level = (want: string | undefined, has?: string[]) => { const w = ORDER.indexOf(want || 'medium'); if (!has?.length) return ORDER[w]; for (let i = w; i >= 0; i--) if (has.includes(ORDER[i])) return ORDER[i]; return ORDER.find((x) => has.includes(x)); };
/** These programs take one message at a time, so an earlier exchange is written out as text. */
const fold = (m: CliAsk['messages']) => (m.length < 2 ? m[0]?.text || '' : `${m.slice(0, -1).map((x) => (x.role === 'user' ? `<earlier_request>\n${x.text}\n</earlier_request>` : `<your_earlier_answer>\n${x.text}\n</your_earlier_answer>`)).join('\n\n')}\n\n${m[m.length - 1].text}`);
const wrap = (q: CliAsk) => `<instructions>\n${q.system}\n\nAnswer with text only, in this one reply. Do not run commands, open files, browse or use any other tool. Everything you need is below.\n</instructions>\n\n${fold(q.messages)}`;
const pics = (q: CliAsk) => q.messages.flatMap((m) => m.images || []);
const when = (t?: number) => (t ? ` It opens again ${new Date(t).toDateString() === new Date().toDateString() ? 'at' : 'on ' + new Date(t).toLocaleDateString([], { weekday: 'long' }) + ' at'} ${new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '');
/** Turns a program's own error into one plain sentence, and remembers a sign-out or a full plan. */
function plain(p: CodeProvider, msg: string, st = 0): CliError {
  const m = msg.replace(/\s+/g, ' ').trim(); if (st === 401 || /not logged in|logged out|please (run|log|sign)|\/login|unauthori[sz]ed|auth_required|authentication (required|failed)|invalid authentication|sign[- ]?in (is )?required|token (has )?expired/i.test(m)) { setCliState(p.id, { signedIn: false }); return new CliError(`${p.name} is signed out. Open Models and sign in again.`, 'signin'); }
  if (/usage limit|hit your .*limit|limit reached|out of (credits|usage|premium)|quota|insufficient credit|premium requests?.*(used|exceed|limit)/i.test(m)) { const full = cliState(p.id)?.full; return new CliError(`Your ${p.name} plan has reached its limit.${when(full && full > Date.now() ? full : undefined)} Pick another model, or set a backup model in Models.`, 'limit'); }
  if (st === 429 || /rate.?limit|too many requests|overloaded/i.test(m)) return new CliError(`${p.name} is busy right now. Wait a minute and try again.`); if (/model.*(not (found|exist|supported|available)|does not exist|may not exist)|unknown model|not have access to/i.test(m)) return new CliError(`Your ${p.name} plan does not include this model. Pick another one.`);
  return new CliError(`${p.name}: ${m.slice(0, 280) || 'it stopped without an answer. Try again.'}`);
}
const SAFE = /^[\w.:@/[\]-]+$/;
export async function askCli(p: CodeProvider, model: string, q: CliAsk): Promise<CliReply> {
  const g = prog(p); if (!g) { setCliState(p.id, { found: false }); throw new CliError(`${p.name} is not on this computer. Open Models to set it up.`, 'missing'); } if (!SAFE.test(model)) throw new CliError('That model name has characters that are not allowed.');
  if (q.messages.some((m) => m.pdf) && p.cli !== 'claude') throw new CliError(`${p.name} cannot read PDF files here. Pick Claude Code, or a model connected with a key, for this.`);
  return turn(p.id, q.signal, async () => { const go = () => (p.cli === 'claude' ? byClaude : p.cli === 'codex' ? byCodex : byAcp)(p, g, model, q); try { return await go().catch((e: any) => { if (e?.why === 'stall' && !q.signal?.aborted) return go(); throw e; }); } catch (e: any) { if (q.signal?.aborted) throw new Error('Stopped'); if (e instanceof CliError && (e.why === 'other' || e.why === 'stall') && !e.message.startsWith(p.name)) throw new CliError(`${p.name}: ${e.message}`); throw e; } });
}
const LIM: Record<string, string> = { five_hour: '5 hours', seven_day: 'This week', seven_day_opus: 'Opus this week', seven_day_sonnet: 'Sonnet this week' };
function limits(p: CodeProvider, i: any) {
  const w = i?.unifiedWindows || {}, l = Object.entries<any>(w).filter(([k, v]) => LIM[k] && typeof v?.utilization === 'number').map(([k, v]) => ({ name: LIM[k], used: Math.round(v.utilization * (v.utilization <= 1 ? 100 : 1)), resets: v.resetsAt ? v.resetsAt * 1000 : undefined }));
  setCliState(p.id, { ...(l.length ? { limits: l } : {}), full: i?.status === 'rejected' && i.resetsAt ? i.resetsAt * 1000 : undefined, extra: !!i?.isUsingOverage });
}
async function byClaude(p: CodeProvider, g: Prog, model: string, q: CliAsk): Promise<CliReply> {
  const sys = path.join(dir('cli', 'tmp'), newId('s') + '.txt'); fs.writeFileSync(sys, q.system); let full = '', r: any, served = '', late = ''; const calm = patience();
  try {
    const c = start(g.file, [...g.args, '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--include-partial-messages', '--safe-mode', '--strict-mcp-config', '--tools', '', '--no-session-persistence', '--model', model, '--effort', level(q.effort, p.models.find((m) => m.id === model)?.efforts) || 'medium', '--system-prompt-file', sys]);
    const content = [...q.messages.flatMap((m) => [...(m.pdf ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: m.pdf.toString('base64') } }] : []), ...(m.images || []).map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data.toString('base64') } }))]), { type: 'text', text: fold(q.messages) }];
    c.stdin!.end(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
    const x = await lines(c, (j) => { if (j.type === 'stream_event') { const d = j.event?.delta; if (j.event?.type === 'content_block_delta' && d?.type === 'text_delta') { calm.talking(); full += d.text; q.onText?.(full); } } else if (j.type === 'assistant') served = j.message?.model || served; else if (j.type === 'rate_limit_event') limits(p, j.rate_limit_info); else if (j.type === 'result') r = j; }, q.signal, calm); late = x.err;
  } finally { fs.rmSync(sys, { force: true }); }
  if (!r) throw plain(p, late); if (r.is_error || r.subtype !== 'success') throw plain(p, String(r.result || r.errors?.join(' ') || late || r.subtype), r.api_error_status || 0); if (r.stop_reason === 'refusal') throw new CliError('The model declined this request. Try wording the idea differently.');
  const u = r.usage || {}, t = String(r.result || ''); return { text: full.length > t.length ? full : t, inT: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), outT: u.output_tokens || 0, cost: cliState(p.id)?.metered ? r.total_cost_usd || 0 : 0, served: served || undefined };
}
/** Everything Codex could do besides answer. Only the ones this version knows are turned off, because an unknown name is an error. */
const EXTRAS = /^(shell_tool|unified_exec|apps|plugins|remote_plugin|browser_use|browser_use_external|computer_use|in_app_browser|image_generation|multi_agent|goals|hooks|tool_suggest|skill_mcp_dependency_install)$/; const known = new Map<string, string[]>();
async function extras(g: Prog): Promise<string[]> { let l = known.get(g.file); if (!l) { const r = await quick(g, ['features', 'list']); l = r.code ? [] : r.out.split('\n').map((x) => x.trim().split(/\s{2,}/)).filter((x) => EXTRAS.test(x[0]) && x[x.length - 1] === 'true').map((x) => x[0]); known.set(g.file, l); } return l.flatMap((x) => ['--disable', x]); }
async function byCodex(p: CodeProvider, g: Prog, model: string, q: CliAsk): Promise<CliReply> {
  const files = pics(q).map((i) => { const f = path.join(dir('cli', 'tmp'), newId('p') + (i.mime === 'image/png' ? '.png' : i.mime === 'image/webp' ? '.webp' : '.jpg')); fs.writeFileSync(f, i.data); return f; }); const out: string[] = []; let u: any, bad = '', x = { code: 0, err: '' };
  try {
    const off = await extras(g); const c = start(g.file, [...g.args, 'exec', ...files.flatMap((f) => ['-i', f]), '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', ...off, '-s', 'read-only', '-C', empty(), '-m', model, '-c', `model_reasoning_effort=${level(q.effort, p.models.find((m) => m.id === model)?.efforts)}`, '-c', 'web_search=disabled', '-']);
    c.stdin!.end(wrap(q)); x = await lines(c, (j) => { if (j.type === 'item.completed' && j.item?.type === 'agent_message' && j.item.text) { out.push(j.item.text); q.onText?.(out.join('\n\n')); } else if (j.type === 'turn.completed') u = j.usage; else if (j.type === 'turn.failed') bad = j.error?.message || 'failed'; else if (j.type === 'error') bad = bad || j.message || ''; }, q.signal);
  } finally { files.forEach((f) => fs.rmSync(f, { force: true })); }
  if (!u && (bad || !out.length)) { let m = bad || x.err; try { const j = JSON.parse(m); m = j.error?.message || j.detail || m; } catch { /* already plain */ } throw plain(p, m); } return { text: out[out.length - 1] || '', inT: u?.input_tokens || 0, outT: u?.output_tokens || 0, cost: 0 };
}

/* ---------- the open Agent Client Protocol: Copilot, Grok and any other tool ---------- */
interface Session { c: ChildProcess; ask: (method: string, params: any) => Promise<any>; sid: string; opts: any; images: boolean; closed: Promise<any>; hear: (f: (u: any) => void) => void }
async function open(p: CodeProvider, g: Prog, signal?: AbortSignal): Promise<Session> {
  const t = p.cli && p.cli !== 'acp' ? TOOLS[p.cli] : null, c = start(g.file, [...g.args, ...(t?.run || [])]); let n = 0, ear: (u: any) => void = () => { }; const wait = new Map<number, { r: (v: any) => void; n: (e: any) => void }>(); const say = (o: any) => c.stdin!.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const drop = (e: any) => { wait.forEach((w) => w.n(e)); wait.clear(); };
  const closed = lines(c, (j) => {
    if (j.method && j.id != null) { if (j.method === 'session/request_permission') { const no = (j.params?.options || []).find((o: any) => /^reject/.test(o.kind)); say({ id: j.id, result: { outcome: no ? { outcome: 'selected', optionId: no.optionId } : { outcome: 'cancelled' } } }); } else say({ id: j.id, error: { code: -32601, message: 'Not available' } }); return; }
    if (j.method === 'session/update') { ear(j.params?.update || {}); return; } const w = wait.get(j.id); if (!w) return; wait.delete(j.id); if (j.error) w.n(plain(p, j.error.code === -32000 ? 'auth_required' : `${j.error.message || ''} ${typeof j.error.data === 'string' ? j.error.data : j.error.data?.message || ''}`)); else w.r(j.result || {});
  }, signal).then((x) => drop(plain(p, x.err)), (e) => drop(e));
  const ask = (method: string, params: any) => new Promise<any>((r, no) => { const i = ++n; wait.set(i, { r, n: no }); say({ id: i, method, params }); });
  const soon = <T,>(x: Promise<T>) => { let k: NodeJS.Timeout; return Promise.race([x, new Promise<T>((_r, no) => { k = setTimeout(() => no(new CliError(`${p.name} did not start in time. Try again.`)), 45000); })]).finally(() => clearTimeout(k)); };
  try { const i = await soon(ask('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'frame-studios', title: 'Frame Studios', version: app.getVersion() } })); const s = await soon(ask('session/new', { cwd: empty(), mcpServers: [] })); setCliState(p.id, { signedIn: true, found: true }); return { c, ask, sid: s.sessionId, opts: s, images: !!i.agentCapabilities?.promptCapabilities?.image, closed, hear: (f) => (ear = f) }; } catch (e) { end(c); throw e; }
}
const flat = (o: any): any[] => (o?.options || []).flatMap((x: any) => x.options || [x]), byKind = (s: any, k: string) => (s.configOptions || []).find((x: any) => x.category === k || x.id === k);
async function byAcp(p: CodeProvider, g: Prog, model: string, q: CliAsk): Promise<CliReply> {
  const s = await open(p, g, q.signal); let full = ''; try {
    const m = byKind(s.opts, 'model'); if (model !== 'default') { if (m) { if (m.currentValue !== model) s.opts = { ...s.opts, ...(await s.ask('session/set_config_option', { sessionId: s.sid, configId: m.id, value: model })) }; } else if (s.opts.models?.currentModelId !== model) await s.ask('session/set_model', { sessionId: s.sid, modelId: model }); }
    const t = byKind(s.opts, 'thought_level'), want = t && level(q.effort, flat(t).map((x) => x.value)); if (t && want && t.currentValue !== want) await s.ask('session/set_config_option', { sessionId: s.sid, configId: t.id, value: want }).catch(() => { });
    if (pics(q).length && !s.images) throw new CliError(`${p.name} cannot look at pictures here. Pick another model for this.`); s.hear((u) => { if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') { full += u.content.text; q.onText?.(full); } });
    const r = await s.ask('session/prompt', { sessionId: s.sid, prompt: [...pics(q).map((i) => ({ type: 'image', mimeType: i.mime, data: i.data.toString('base64') })), { type: 'text', text: wrap(q) }] }); if (r.stopReason === 'refusal') throw new CliError('The model declined this request. Try wording the idea differently.');
    return { text: full, inT: r.usage?.inputTokens || Math.round(wrap(q).length / 3.6), outT: r.usage?.outputTokens || Math.round(full.length / 3.6), cost: 0 };
  } finally { end(s.c); }
}

/* ---------- checking, model lists, signing in ---------- */
const CLAUDE: CodeModel[] = [['opus', 'Claude Opus'], ['sonnet', 'Claude Sonnet'], ['haiku', 'Claude Haiku']].map(([i, label]) => ({ id: i, label, vision: true, efforts: ORDER }));
const keep = (p: CodeProvider, l: CodeModel[]) => l.map((m) => ({ ...m, tested: p.models.find((x) => x.id === m.id)?.tested }));
/** Asks the program itself, so the list is what this person's plan offers. Nothing here uses any of the plan. */
export async function cliModels(p: CodeProvider): Promise<CodeModel[]> {
  const g = prog(p); if (!g) throw new CliError(`${p.name} is not on this computer yet.`, 'missing'); let l: CodeModel[] = [];
  if (p.cli === 'claude') { const c = start(g.file, [...g.args, '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', '--safe-mode', '--strict-mcp-config', '--tools', '', '--no-session-persistence']); c.stdin!.write(JSON.stringify({ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } }) + '\n'); const t = setTimeout(() => end(c), 20000);
    await lines(c, (j) => { if (j.type !== 'control_response') return; for (const m of j.response?.response?.models || []) if (m.value && m.value !== 'default' && SAFE.test(m.value)) l.push({ id: m.value, label: /claude/i.test(m.displayName) ? m.displayName : `Claude ${m.displayName}`, note: m.description, vision: true, efforts: m.supportsEffort === false ? undefined : m.supportedEffortLevels }); end(c); }).catch(() => { }); clearTimeout(t); if (!l.length) l = CLAUDE; }
  else if (p.cli === 'codex') { const r = await quick(g, ['debug', 'models']); try { l = JSON.parse(r.out.slice(r.out.indexOf('{'))).models.filter((m: any) => m.visibility === 'list').sort((a: any, b: any) => (a.priority ?? 99) - (b.priority ?? 99)).map((m: any): CodeModel => ({ id: m.slug, label: m.display_name || m.slug, note: m.description, vision: !m.input_modalities || m.input_modalities.includes('image'), efforts: m.supported_reasoning_levels?.map((x: any) => x.effort).filter((x: string) => ORDER.includes(x)) })); } catch { /* an older version without a list */ } if (!l.length) l = p.models; }
  else { const s = await open(p, g); try { const m = byKind(s.opts, 'model'); l = m ? flat(m).map((x) => ({ id: x.value, label: x.name, note: x.description, vision: s.images })) : (s.opts.models?.availableModels || []).map((x: any) => ({ id: x.modelId, label: x.name, note: x.description, vision: s.images })); if (!l.length) l = [{ id: 'default', label: `${p.name} default`, vision: s.images }]; } finally { end(s.c); } }
  if (!l.length) throw new CliError(`${p.name} did not list any models. Type a model name instead.`); l = keep(p, l.filter((m) => SAFE.test(m.id))); const q = codeProvider(p.id); saveCode({ ...q, models: [...l, ...q.models.filter((m) => m.note === 'Added by you' && !l.some((x) => x.id === m.id))] }); return codeProvider(p.id).models;
}
const nice = (s?: string) => (s ? s.replace(/^claude[_ ]?/i, '').replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '');
/** Looks for the program and asks whether someone is signed in. Only the plan's name is kept from the answer. */
export async function checkCli(i: string): Promise<CliState> {
  const p = codeProvider(i), g = prog(p), at = Date.now(); if (!g) { setCliState(i, { found: false, signedIn: undefined, version: undefined, at }); return cliState(i)!; }
  if (p.cli === 'claude') { const [v, s] = await Promise.all([quick(g, [...g.args, '--version']), quick(g, [...g.args, 'auth', 'status'])]); let j: any = {}; try { j = JSON.parse(s.out.slice(s.out.indexOf('{'), s.out.lastIndexOf('}') + 1)); } catch { /* an older version */ } const sub = j.subscriptionType || ''; setCliState(i, { found: v.code === 0, version: v.out.match(/\d+\.\d+\.\d+/)?.[0], signedIn: !!j.loggedIn, plan: sub ? `Claude ${nice(sub)}` : '', metered: !!j.loggedIn && !sub, at }); }
  else if (p.cli === 'codex') { const [v, s] = await Promise.all([quick(g, [...g.args, '--version']), quick(g, [...g.args, 'login', 'status'])]); const key = /api key/i.test(s.out); setCliState(i, { found: v.code === 0, version: v.out.match(/\d+\.\d+\.\d+/)?.[0], signedIn: s.code === 0, plan: s.code === 0 && !key ? 'ChatGPT' : '', metered: s.code === 0 && key, at }); }
  else { const v = p.cli === 'acp' ? null : await quick(g, ['--version']); setCliState(i, { found: true, version: v?.out.match(/\d+\.\d+\.\d+/)?.[0], at }); }
  return cliState(i)!;
}
const subs = () => providers().code.filter((p) => p.kind === 'cli');
/** At start only the ones in use are looked at. The Models page looks at all of them. */
export const checkAll = (all: boolean) => Promise.all(subs().filter((p) => all || p.on).map((p) => checkCli(p.id).catch(() => null)));
export async function connect(i: string): Promise<CliState> {
  const s = await checkCli(i), p = codeProvider(i); if (!s.found) throw new CliError(`${p.name} is not on this computer yet. Install it, then try again.`, 'missing'); if (s.signedIn === false && (p.cli === 'claude' || p.cli === 'codex')) throw new CliError(`Sign in to ${p.name} first.`, 'signin');
  await cliModels(p); saveCode({ ...codeProvider(i), on: true }); return cliState(i)!;
}
export function disconnect(i: string) { saveCode({ ...codeProvider(i), on: false }); }
/** Opens the program's own sign-in in a window of its own, then watches until it says someone is signed in. */
const watching = new Map<string, number>();
export async function signIn(i: string): Promise<void> {
  const p = codeProvider(i), g = prog(p), t = p.cli && p.cli !== 'acp' ? TOOLS[p.cli] : null; if (!g || !t) throw new CliError(`${p.name} is not on this computer yet.`, 'missing'); const me = Date.now(); watching.set(i, me);
  if (win) spawn('cmd.exe', ['/d', '/s', '/c', `"start "Sign in to ${p.name}" cmd.exe /d /s /c ""${g.file}" ${t.login.join(' ')} & echo. & echo You can close this window and go back to Frame Studios. & pause""`], { windowsVerbatimArguments: true, windowsHide: true, cwd: empty(), env: env(), detached: true, stdio: 'ignore' }).unref();
  else { const c = start(g.file, t.login); c.stdin!.end(); }
  void (async () => { for (let n = 0; n < 100 && watching.get(i) === me; n++) { await new Promise((r) => setTimeout(r, 3000)); if (p.cli === 'claude' || p.cli === 'codex') { const s = await checkCli(i).catch(() => null); if (!s?.signedIn) continue; } else { if (n % 4 !== 3) continue; } const ok = await connect(i).then(() => true, () => false); if (ok) { watching.delete(i); return; } } })();
}
