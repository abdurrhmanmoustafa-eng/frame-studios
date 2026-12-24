// Real transcript and real local video on this computer, through the app's own calls. Needs real-local.mjs first.
import { launch } from './drive.mjs'; import path from 'node:path'; import fs from 'node:fs';
const A = await launch('real2', { keep: true, env: { FS_HF: '', FS_ENGINE: '' } }); const { call, page } = A; const t0 = Date.now(), log = (...a) => console.log(Math.round((Date.now() - t0) / 1000) + 's', ...a);
fs.mkdirSync('.dev/real2/whisper', { recursive: true }); for (const f of fs.readdirSync('.dev/real/whisper')) if (!fs.existsSync('.dev/real2/whisper/' + f)) fs.copyFileSync('.dev/real/whisper/' + f, '.dev/real2/whisper/' + f);
await call('settings.set', { onboarded: true, localDir: path.resolve('../local-models') });
const wait = async (id) => { let last = ''; for (;;) { const j = (await call('app.init')).jobs.find((x) => x.id === id); const s = j ? `${j.title} | ${j.status} | ${j.step || j.message || ''} ${Math.round((j.progress || 0) * 100)}% ${j.error || ''}` : 'no job'; if (s !== last) { log(s); last = s; } if (!j || !['running', 'queued'].includes(j.status)) return j; await page.waitForTimeout(1500); } };
const jid = (r) => typeof r === 'string' ? r : r.id;
if (process.argv.includes('speech')) {
  const line = 'Frame Studios turns a short idea into a finished video. First you choose a style, then the model writes every scene. Editing takes seconds, because you simply describe the change you want.';
  const j = await wait(jid(await call('audio.speak', { text: line, voice: { engine: 'windows', voice: '' } }))); const aid = j.result?.asset; log('asset', aid); const truth = await call('asset.words', { id: aid });
  const t1 = Date.now(); const r = await wait(jid(await call('asset.transcribe', { id: aid }))); const t = await call('asset.words', { id: aid }); const ws = t.words || t, tw = truth.words || truth; const n = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  log(`heard (${t.source}): ${ws.map((w) => w.text).join(' ')}`); let k = 0, ok = 0; const off = []; for (const w of tw) { const i = ws.findIndex((x, q) => q >= k && q < k + 4 && n(x.text) === n(w.text)); if (i >= 0) { ok++; k = i + 1; off.push(Math.abs(ws[i].t0 - w.t0)); } } off.sort((x, y) => x - y); log(`matched ${ok} of ${tw.length} words; start times differ by ${off[Math.floor(off.length / 2)]?.toFixed(2)} s typically, ${off.at(-1)?.toFixed(2)} s at most; took ${((Date.now() - t1) / 1000).toFixed(1)} s`);
}
if (process.argv.includes('video')) {
  log(JSON.stringify(await call('local.state')).slice(0, 900));
  const r = await call('video.generate', { provider: 'local', model: 'wan21-1.3b', mode: 't2v', prompt: 'A red paper boat floating down a rainy city street at night, neon reflections on wet asphalt, close low camera, cinematic', values: { prompt: 'A red paper boat floating down a rainy city street at night, neon reflections on wet asphalt, close low camera, cinematic', size: '480x272', seconds: 2, steps: 20, seed: 42 } }); log('started', JSON.stringify(r).slice(0, 300)); const j = await wait(jid(Array.isArray(r) ? r[0] : r.jobs?.[0] || r)); log(JSON.stringify(j).slice(0, 800));
}
await A.close(); process.exit(0);
