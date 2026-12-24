import { launch, connect } from './drive.mjs'; const A = await launch('look'); const { page, shot, nav, call } = A;
try { await shot('01-welcome'); await page.keyboard.press('Escape'); await page.waitForTimeout(1200); await shot('02-home');
  for (const [i, l] of ['Code Studio', 'Generate', 'AI editor', 'Audio', 'Templates', 'Projects', 'Assets', 'Brand kits', 'Models', 'Renders', 'Settings'].entries()) { await nav(l); await page.waitForTimeout(500); await shot(String(i + 3).padStart(2, '0') + '-' + l.toLowerCase().replace(/ /g, '-')); }
} catch (e) { console.log('STOP', e.message.slice(0, 900)); await shot('99-stop'); } console.log(A.errors.slice(0, 12).join('\n---\n') || 'no console errors'); await A.close(); process.exit(0);
