import { build } from 'esbuild'; import fs from 'node:fs';
fs.rmSync('dist-electron', { recursive: true, force: true });
await build({ entryPoints: { main: 'electron/main.ts', preload: 'electron/preload.ts', synth: 'electron/synth-worker.ts' }, bundle: true, platform: 'node', target: 'node24', format: 'cjs', outdir: 'dist-electron', outExtension: { '.js': '.cjs' }, external: ['electron'], sourcemap: false, logLevel: 'warning' });
console.log('main built');
