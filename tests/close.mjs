// How long the app takes to be gone after its window is closed: at rest, and while a scene is stuck in an endless loop.
import { launch } from './drive.mjs'; let bad = 0;
for (const stuck of [false, true]) {
  const A = await launch('close' + (stuck ? '2' : '')); await A.page.keyboard.press('Escape'); await A.page.waitForTimeout(1200);
  if (stuck) { const p = await A.call('project.new', { kind: 'code', name: 'Loop' }); void A.page.evaluate((pid) => window.studio.call('studio.check', { pid, scene: { id: 's1', title: 'x', html: '<div id="root"></div><script>for(;;){}</script>', controls: [], vars: {}, duration: 2, status: 'ready', versions: [], seed: 7 } }), p.id).catch(() => { }); await A.page.waitForTimeout(2500); }
  const p = A.app.process(), gone = new Promise((r) => p.on('exit', r)); A.app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows().find((w) => w.isVisible()).close(), 50); }).catch(() => { });
  const t = Date.now(), c = await Promise.race([gone, new Promise((r) => setTimeout(() => r('still running'), 25000))]); const ok = c !== 'still running' && Date.now() - t < 7000; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', stuck ? 'with a stuck scene:' : 'at rest:', 'closed in', Date.now() - t, 'ms, code', c); if (c === 'still running') p.kill();
}
process.exit(bad ? 1 : 0);
