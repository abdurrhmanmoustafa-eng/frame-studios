// Bundles one TypeScript file and runs it inside Electron, for engine checks.
import { build } from 'esbuild'; import { spawn } from 'node:child_process'; import electron from 'electron'; import fs from 'node:fs'; import path from 'node:path';
const src = process.argv[2]; const out = path.resolve('.dev', path.basename(src).replace(/\.ts$/, (process.env.PART || '') + '.cjs')); fs.mkdirSync('.dev', { recursive: true });
await build({ entryPoints: [src], bundle: true, platform: 'node', target: 'node24', format: 'cjs', outfile: out, external: ['electron'], logLevel: 'warning', banner: { js: "{const f=require('fs'),a=require('electron').app;a.exit=(c)=>{if(process.env.EXIT_FILE)f.writeFileSync(process.env.EXIT_FILE,String(c||0));process.kill(process.pid);}}" } });
fs.copyFileSync('dist-electron/synth.cjs', '.dev/synth.cjs'); if (!fs.existsSync('.dev/package.json')) fs.writeFileSync('.dev/package.json', '{}');
const mark = path.resolve('.dev', 'exit-' + process.pid); const env = { ...process.env, EXIT_FILE: mark, FS_APP: path.resolve('.'), FS_DATA_DIR: process.env.FS_DATA_DIR || path.resolve('.dev/data') }; delete env.ELECTRON_RUN_AS_NODE;
const p = spawn(electron, ['--user-data-dir=' + path.join(env.FS_DATA_DIR, 'chrome'), out, ...process.argv.slice(3)], { stdio: 'inherit', env }); p.on('exit', (c) => { let k = c ?? 1; if (fs.existsSync(mark)) { k = +fs.readFileSync(mark, 'utf8'); fs.rmSync(mark); } process.exit(k); });
// A stuck page must not leave a window behind.
setTimeout(() => { spawn('taskkill', ['/F', '/T', '/PID', String(p.pid)], { stdio: 'ignore' }).on('exit', () => { console.log('stopped: over the time limit'); process.exit(1); }); }, 1000 * (+process.env.LIMIT || 55));
