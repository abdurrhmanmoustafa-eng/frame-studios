import { app, protocol, session } from 'electron';
import fs from 'node:fs'; import path from 'node:path'; import { Readable } from 'node:stream'; import { pathToFileURL } from 'node:url';
import type { Brand, Project, Scene, SceneControl } from '../shared/types'; import { fitScene, type Fit } from '../shared/stage';
import { DATA, getAsset, getBrand, getProject } from './store';
import { faces, fontFamilies, fontFile, hasItalic, iconSvg, libPath, refThumb } from './library';

const ROOT = process.env.FS_APP || app.getAppPath(); export const LIB = path.join(ROOT, 'dist-lib'), UI = path.join(ROOT, 'dist');
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.ico': 'image/x-icon' };
export const mime = (f: string) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';

export interface PageOpts { width: number; height: number; fps: number; capture?: boolean; brand?: Brand | null; assetBase: string }
export const controlValues = (sc: Pick<Scene, 'controls' | 'vars'>): Record<string, any> => { const o: Record<string, any> = {}; for (const c of sc.controls) o[c.id] = sc.vars[c.id] ?? c.value; return { ...sc.vars, ...o }; };
const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' studio://lib; style-src 'unsafe-inline' studio://lib; font-src studio: data:; img-src studio: data: blob:; media-src studio: data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/** Split whatever the model wrote (fragment or whole document) into safe scene content. */
export function normalizeScene(html: string): string {
  let h = html.trim(); const body = h.match(/<body[^>]*>([\s\S]*?)<\/body>/i); const head = h.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  if (body) { const st = (head?.[1].match(/<style[\s\S]*?<\/style>/gi) || []).join('\n'); const hs = (head?.[1].match(/<script(?![^>]*\bsrc=)[\s\S]*?<\/script>/gi) || []).join('\n'); h = st + '\n' + body[1] + '\n' + hs; } else h = h.replace(/<!doctype[^>]*>|<\/?html[^>]*>|<\/?body[^>]*>/gi, '').replace(/<head[^>]*>|<\/head>|<meta[^>]*>|<title>[\s\S]*?<\/title>/gi, '');
  return h.replace(/<script[^>]*\bsrc=["'][^"']*(gsap|three|SplitText|DrawSVG|CustomEase|MotionPath|MorphSVG)[^"']*["'][^>]*>\s*<\/script>/gi, '').replace(/<link[^>]*(googleapis|gstatic|stylesheet)[^>]*>/gi, '').replace(/@import\s+url\([^)]*\);?/gi, '').trim();
}
export function scenePage(sc: Pick<Scene, 'id' | 'html' | 'controls' | 'vars' | 'duration' | 'seed'>, o: PageOpts): string {
  const h = sc.html, vars = controlValues(sc), plugins = ['SplitText', 'CustomEase', 'CustomBounce', 'CustomWiggle', 'DrawSVGPlugin', 'MorphSVGPlugin', 'MotionPathPlugin', 'Physics2DPlugin', 'ScrambleTextPlugin', 'TextPlugin'].filter((p) => new RegExp(p === 'DrawSVGPlugin' ? 'drawSVG|DrawSVG' : p === 'MorphSVGPlugin' ? 'morphSVG|MorphSVG' : p === 'MotionPathPlugin' ? 'motionPath|MotionPath' : p === 'TextPlugin' ? 'TextPlugin|text\\s*:' : p === 'ScrambleTextPlugin' ? 'scrambleText|ScrambleText' : p === 'Physics2DPlugin' ? 'physics2D|Physics2D' : p === 'CustomBounce' || p === 'CustomWiggle' ? p : p === 'CustomEase' ? 'CustomEase|CustomBounce|CustomWiggle' : p).test(h));
  const kit = /FSKit\./.test(h), three = /THREE\b|style:\s*["'](ember|productspin|launch)["']/.test(h);
  const lib = kit ? fs.readFileSync(path.join(LIB, 'kits.js'), 'utf8') : '';
  let fontSrc = h; if (kit) { const m = h.match(/style:\s*"([\w-]+)"/); fontSrc += m ? (lib.split(`    ${m[1]}: function (c)`)[1] || '').split('\n    ' + '},')[0].slice(0, 9000) : ''; if (/captions\(/.test(h)) fontSrc += "'Figtree' 'Geist' 'Anton' 'Geist Mono' 'Instrument Serif'"; if (/overlay\(/.test(h)) fontSrc += "'Figtree'"; }
  const custom = o.brand?.fonts.files || []; const mine = [...new Set(custom.map((f) => f.family))], fams = [...fontFamilies().filter((f) => !mine.includes(f) && new RegExp('["\'`,:>]\\s*' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*["\'`,;}<]').test(fontSrc)), ...mine];
  if (o.brand) for (const f of [o.brand.fonts.heading, o.brand.fonts.body]) if (f && !fams.includes(f)) fams.push(f);
  const fonts = fams.flatMap((f) => [`400 40px "${f}"`, `800 40px "${f}"`, ...(/italic/.test(fontSrc) && hasItalic(f) ? [`italic 400 40px "${f}"`, `italic 800 40px "${f}"`] : [])]);
  const face = custom.map((f) => `@font-face{font-family:"${f.family.replace(/"/g, '')}";font-weight:${f.weight};src:url("${o.assetBase}brandfont/${encodeURIComponent(f.file)}")}`).join('');
  const cfg = { id: sc.id, width: o.width, height: o.height, fps: o.fps, duration: sc.duration, seed: sc.seed || 7, vars, capture: !!o.capture, assetBase: o.assetBase + 'asset/', fonts, brandColors: o.brand?.colors || [], brand: o.brand ? { name: o.brand.name, tagline: o.brand.tagline, fonts: { heading: o.brand.fonts.heading, body: o.brand.fonts.body } } : null };
  return `<!doctype html><html><head><meta charset="utf-8"><script id="fs-config" type="application/json">${json(cfg)}</script><style>${faces(fams.filter((f) => !mine.includes(f)))}${face}*{box-sizing:border-box}html,body{margin:0;background:transparent;overflow:hidden}#stage{position:absolute;left:0;top:0;width:${o.width}px;height:${o.height}px;overflow:hidden}${o.brand ? `:root{--font-heading:"${o.brand.fonts.heading}";--font-body:"${o.brand.fonts.body}"}` : ''}</style><script src="studio://lib/runtime.js"></script><script src="studio://lib/gsap.min.js"></script>${plugins.map((p) => `<script src="studio://lib/${p}.min.js"></script>`).join('')}${plugins.length ? `<script>gsap.registerPlugin(${plugins.map((p) => `window.${p}`).join(',')})</script>` : ''}${three ? '<script src="studio://lib/three.js"></script>' : ''}${kit ? '<script src="studio://lib/kits.js"></script>' : ''}</head><body><div id="stage"></div><template id="fs-scene">${normalizeScene(h)}</template></body></html>`;
}

/** The outer page for a scene that was drawn for another frame size. Only the drawing window uses it. The live preview scales its own frame. */
const stagePage = (f: Fit, W: number, H: number) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style></head><body><script id="fs-stage" type="application/json">${json({ ...f, W, H })}</script><script src="studio://lib/stage.js"></script></body></html>`;

/* ad hoc scenes: style previews, checks, captions. They live only in memory. */
const temp = new Map<string, { scene: Scene; opts: Omit<PageOpts, 'assetBase'> }>();
export function putTemp(scene: Scene, opts: Omit<PageOpts, 'assetBase'>): string { const k = scene.id + '-' + Math.random().toString(36).slice(2, 9); temp.set(k, { scene, opts }); if (temp.size > 400) temp.delete(temp.keys().next().value!); return `studio://scene/temp/${k}/index.html`; }

const res = (body: any, type: string, x: Record<string, string> = {}, status = 200) => new Response(body, { status, headers: { 'content-type': type, 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', ...x } });
export function serveFile(f: string, req: Request, cache = 'no-cache'): Response {
  let st: fs.Stats; try { st = fs.statSync(f); } catch { return res('Not found', 'text/plain', {}, 404); }
  const range = req.headers.get('range'), type = mime(f), h = { 'accept-ranges': 'bytes', 'cache-control': cache };
  if (range) { const m = range.match(/bytes=(\d*)-(\d*)/); if (m) { let a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), b = m[1] && m[2] ? +m[2] : st.size - 1; b = Math.min(b, st.size - 1); if (a > b) return res('', type, { 'content-range': `bytes */${st.size}` }, 416); return res(Readable.toWeb(fs.createReadStream(f, { start: a, end: b })) as any, type, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': String(b - a + 1) }, 206); } }
  if (st.size < 4e6) return res(fs.readFileSync(f), type, h);
  return res(Readable.toWeb(fs.createReadStream(f)) as any, type, { ...h, 'content-length': String(st.size) });
}
const inside = (base: string, rel: string) => { const f = path.resolve(base, rel); return f === path.resolve(base) || f.startsWith(path.resolve(base) + path.sep) ? f : null; };
function brandFile(b: Brand | undefined, name: string) { return b ? inside(path.join(DATA, 'brands', b.id), name) : null; }
export function assetFile(ref: string, brandId?: string): string | null { if (ref.startsWith('brand:')) { const [, bid, f] = ref.split(':'); return brandFile(getBrand(bid), f); } void brandId; const a = getAsset(ref); return a ? a.proxy || a.path : null; }

async function handle(req: Request, scenesOnly: boolean): Promise<Response> {
  const u = new URL(req.url), p = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  if (u.host === 'lib') { const f = inside(LIB, p); return f ? serveFile(f, req, 'max-age=60') : res('', 'text/plain', {}, 404); }
  if (u.host === 'library') { // open to scenes too, but only for fonts, pictures and icons
    const [k, ...r] = p.split('/'), rest = r.join('/'); if (k === 'faces.css') return res(faces(), 'text/css', { 'cache-control': 'no-cache' }); if (k === 'font') { const f = fontFile(r[0], r.slice(1).join('/')); return f ? serveFile(f, req, 'max-age=86400') : res('', 'text/plain', {}, 404); }
    if (k === 'pic') { const f = libPath('pic/' + rest); return f ? serveFile(f, req, 'max-age=3600') : res('', 'text/plain', {}, 404); } if (k === 'icon') { const v = iconSvg(r[0], r.slice(1).join('/'), u.searchParams.get('c') || undefined); return v ? res(v, 'image/svg+xml', { 'cache-control': 'max-age=3600' }) : res('', 'text/plain', {}, 404); }
    if (scenesOnly) return res('', 'text/plain', {}, 403); if (k === 'refthumb') { const f = await refThumb(rest); return f ? serveFile(f, req, 'max-age=3600') : res('', 'text/plain', {}, 404); } const f = k === 'sound' || k === 'ref' ? libPath(k + '/' + rest) : null; return f ? serveFile(f, req) : res('', 'text/plain', {}, 404);
  }
  if (u.host === 'scene') {
    const [pid, sid, kind, ...rest] = p.split('/'); let sc: Scene | undefined, o: PageOpts, proj: Project | null = null; const base = `studio://scene/${pid}/${sid}/`;
    if (pid === 'temp') { const t = temp.get(sid); if (!t) return res('Expired', 'text/plain', {}, 404); sc = t.scene; o = { ...t.opts, assetBase: base }; }
    else { try { proj = getProject(pid); } catch { return res('', 'text/plain', {}, 404); } sc = proj.scenes[sid]; o = { width: proj.width, height: proj.height, fps: proj.fps, brand: getBrand(proj.brandId), assetBase: base, capture: u.searchParams.has('capture') }; }
    if (!sc) return res('Not found', 'text/plain', {}, 404);
    const fit = fitScene(sc.html, o.width, o.height); if (fit && o.capture && kind === 'index.html') return res(stagePage(fit, o.width, o.height), 'text/html; charset=utf-8', { 'content-security-policy': CSP.replace("frame-src 'none'", 'frame-src studio://scene'), 'cache-control': 'no-store' });
    if (kind === 'index.html' || (kind === 'inner.html' && fit)) return res(scenePage(sc, fit ? { ...o, width: fit.w, height: fit.h } : o), 'text/html; charset=utf-8', { 'content-security-policy': CSP, 'cache-control': 'no-store' });
    if (kind === 'brandfont') { const f = brandFile(o.brand || undefined, rest.join('/')); return f ? serveFile(f, req) : res('', 'text/plain', {}, 404); }
    if (kind === 'asset') { // a scene can only open pictures and video it was given
      const ref = rest.join('/'), vals = JSON.stringify(controlValues(sc)) + sc.html, ok = vals.includes(ref) || proj?.attachments.includes(ref); const f = ok ? assetFile(ref) : null; return f ? serveFile(f, req) : res('', 'text/plain', {}, 404);
    }
    return res('', 'text/plain', {}, 404);
  }
  if (scenesOnly) return res('', 'text/plain', {}, 403);
  if (u.host === 'app') { const f = inside(UI, p || 'index.html'); return f && fs.existsSync(f) ? serveFile(f, req) : res('', 'text/plain', {}, 404); }
  if (u.host === 'media') {
    const [k, ...r] = p.split('/'), ref = r.join('/');
    if (k === 'asset') { const f = assetFile(ref); return f ? serveFile(f, req) : res('', 'text/plain', {}, 404); }
    if (k === 'thumb') { const a = getAsset(ref); return a?.thumb ? serveFile(a.thumb, req) : res('', 'text/plain', {}, 404); }
    if (k === 'data') { const f = inside(DATA, ref); return f && /\.(jpg|png|webp|svg|gif|wav|mp3|mp4)$/i.test(f) ? serveFile(f, req) : res('', 'text/plain', {}, 404); }
    if (k === 'remote') { const t = new URL(ref + u.search); if (t.protocol !== 'https:' || !/(^|\.)(fal\.media|fal\.ai|replicate\.delivery|replicate\.com|googleapis\.com)$/.test(t.hostname)) return res('', 'text/plain', {}, 403); const x = await fetch(t.href); return res(x.body, x.headers.get('content-type') || 'image/jpeg', { 'cache-control': 'max-age=86400' }, x.status); }
  }
  return res('', 'text/plain', {}, 404);
}
export function registerProtocols() {
  session.defaultSession.protocol.handle('studio', (r) => handle(r, false).catch(() => res('', 'text/plain', {}, 500)));
  const s = session.fromPartition('scene'); s.protocol.handle('studio', (r) => handle(r, true).catch(() => res('', 'text/plain', {}, 500)));
  for (const ss of [session.defaultSession, s]) { ss.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(studio|data|blob|devtools|chrome-extension):/.test(d.url) })); ss.setPermissionRequestHandler((_w, _p, cb) => cb(false)); ss.setPermissionCheckHandler(() => false); }
}
export { pathToFileURL }; export type { SceneControl };
protocol.registerSchemesAsPrivileged([{ scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, bypassCSP: false } }]);
