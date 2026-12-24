import fs from 'node:fs'; import path from 'node:path'; import { build } from 'esbuild';
const out = 'dist-lib'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out + '/fonts', { recursive: true });
for (const f of ['gsap', 'SplitText', 'CustomEase', 'CustomBounce', 'CustomWiggle', 'EasePack', 'DrawSVGPlugin', 'MorphSVGPlugin', 'MotionPathPlugin', 'Physics2DPlugin', 'ScrambleTextPlugin', 'TextPlugin']) fs.copyFileSync(`node_modules/gsap/dist/${f}.min.js`, `${out}/${f}.min.js`);
fs.copyFileSync('lib/runtime.js', out + '/runtime.js'); fs.copyFileSync('lib/stage.js', out + '/stage.js'); fs.writeFileSync(out + '/kits.js', fs.readFileSync('lib/kits.js', 'utf8').replace('/*LOOKS*/', () => fs.readFileSync('lib/looks.js', 'utf8').trimEnd()));
await build({ stdin: { contents: `import * as T from 'three'; import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'; globalThis.THREE = {...T, RoundedBoxGeometry};`, resolveDir: '.' }, bundle: true, minify: true, format: 'iife', outfile: out + '/three.js' });
const V = '@fontsource-variable/', F = '@fontsource/';
const fonts = [
  ['Figtree', V + 'figtree', 'figtree-latin-wght-normal', '300 900'], ['Figtree', V + 'figtree', 'figtree-latin-wght-italic', '300 900', 'italic'], ['Geist', V + 'geist', 'geist-latin-wght-normal', '100 900'], ['Geist Mono', V + 'geist-mono', 'geist-mono-latin-wght-normal', '100 900'],
  ['Bricolage Grotesque', V + 'bricolage-grotesque', 'bricolage-grotesque-latin-wght-normal', '200 800'], ['Space Grotesk', V + 'space-grotesk', 'space-grotesk-latin-wght-normal', '300 700'], ['Familjen Grotesk', V + 'familjen-grotesk', 'familjen-grotesk-latin-wght-normal', '400 700'],
  ['Archivo', V + 'archivo', 'archivo-latin-wght-normal', '100 900'], ['Syne', V + 'syne', 'syne-latin-wght-normal', '400 800'], ['Unbounded', V + 'unbounded', 'unbounded-latin-wght-normal', '200 900'], ['Fraunces', V + 'fraunces', 'fraunces-latin-wght-normal', '100 900'],
  ['Playfair Display', V + 'playfair-display', 'playfair-display-latin-wght-normal', '400 900'], ['Playfair Display', V + 'playfair-display', 'playfair-display-latin-wght-italic', '400 900', 'italic'], ['Caveat', V + 'caveat', 'caveat-latin-wght-normal', '400 700'],
  ['Anton', F + 'anton', 'anton-latin-400-normal', '400'], ['Bebas Neue', F + 'bebas-neue', 'bebas-neue-latin-400-normal', '400'], ['Bangers', F + 'bangers', 'bangers-latin-400-normal', '400'], ['Instrument Serif', F + 'instrument-serif', 'instrument-serif-latin-400-normal', '400'], ['Instrument Serif', F + 'instrument-serif', 'instrument-serif-latin-400-italic', '400', 'italic'],
  ['Patrick Hand', F + 'patrick-hand', 'patrick-hand-latin-400-normal', '400'], ['Special Elite', F + 'special-elite', 'special-elite-latin-400-normal', '400'], ['UnifrakturCook', F + 'unifrakturcook', 'unifrakturcook-latin-700-normal', '700'], ['VT323', F + 'vt323', 'vt323-latin-400-normal', '400'], ['Press Start 2P', F + 'press-start-2p', 'press-start-2p-latin-400-normal', '400'],
];
let css = '';
for (const [fam, pkg, file, w, st] of fonts) {
  for (const ext of ['', '-ext']) { // latin plus accented letters
    const n = file.replace('-latin-', `-latin${ext}-`); const src = `node_modules/${pkg}/files/${n}.woff2`; if (!fs.existsSync(src)) { if (!ext) throw new Error('missing ' + src); continue; }
    fs.copyFileSync(src, `${out}/fonts/${n}.woff2`);
    css += `@font-face{font-family:"${fam}";font-weight:${w};font-style:${st || 'normal'};font-display:block;src:url("studio://lib/fonts/${n}.woff2") format("woff2");${ext ? 'unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2C60-2C7F,U+A720-A7FF' : ''}}\n`;
  }
}
fs.writeFileSync(out + '/fonts.css', css);
if (fs.existsSync('assets/lib')) fs.cpSync('assets/lib', out, { recursive: true });
// Licences of everything that ships inside the app.
const pk = ['gsap', 'three', 'react', 'react-dom', 'scheduler', 'zustand', 'kubai-icons-react', 'kubai-icons-static', '@anthropic-ai/sdk', ...new Set(fonts.map((f) => f[1]))]; let lic = 'Frame Studios includes the software and fonts below. Electron and Chromium licences are in their own files next to this one.\n';
for (const n of pk) { const d = 'node_modules/' + n; if (!fs.existsSync(d)) continue; const j = JSON.parse(fs.readFileSync(d + '/package.json', 'utf8')), f = fs.readdirSync(d).find((x) => /^licen[sc]e/i.test(x)); lic += `\n${'='.repeat(70)}\n${n} ${j.version}  (${typeof j.license === 'string' ? j.license : 'see below'})\n${'='.repeat(70)}\n${f ? fs.readFileSync(d + '/' + f, 'utf8') : typeof j.homepage === 'string' ? j.homepage : ''}\n`; } fs.writeFileSync(out + '/licences.txt', lic);
{ /* the built-in library and the project whose layout ideas and wording structure were adapted */
  const head = (t) => `\n${'='.repeat(70)}\n${t}\n${'='.repeat(70)}\n`; let add = head('Parallax by Nick Vasilescu (MIT). Page layouts and feature ideas were adapted from it.') + fs.readFileSync('build/notices/parallax.txt', 'utf8');
  for (const d of fs.readdirSync('library/packs')) { const f = fs.readdirSync('library/packs/' + d).find((x) => /^credits/i.test(x)); if (f) add += head('Library pictures: ' + d.replace(/^res-/, '')) + fs.readFileSync(`library/packs/${d}/${f}`, 'utf8'); }
  if (fs.existsSync('library/sounds/CREDITS.md')) add += head('Library sounds') + fs.readFileSync('library/sounds/CREDITS.md', 'utf8');
  for (const d of fs.readdirSync('library/fonts')) { const f = fs.readdirSync('library/fonts/' + d).find((x) => /^(ofl|licen[sc]e|copyright)/i.test(x)); if (f) add += head('Library font: ' + d) + fs.readFileSync(`library/fonts/${d}/${f}`, 'utf8'); }
  fs.appendFileSync(out + '/licences.txt', add); }
console.log('lib built', fs.readdirSync(out + '/fonts').length, 'font files');
