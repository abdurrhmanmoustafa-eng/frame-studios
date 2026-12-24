import { build } from 'esbuild'; import { spawnSync } from 'node:child_process'; import fs from 'node:fs';
fs.mkdirSync('.dev', { recursive: true }); const t = fs.readdirSync('tests').filter((f) => f.endsWith('.test.ts'));
await build({ entryPoints: t.map((f) => 'tests/' + f), bundle: true, platform: 'node', format: 'cjs', outdir: '.dev/unit', outExtension: { '.js': '.cjs' }, logLevel: 'warning' });
process.exit(spawnSync(process.execPath, ['--test', ...t.map((f) => '.dev/unit/' + f.replace('.ts', '.cjs'))], { stdio: 'inherit' }).status ?? 1);
