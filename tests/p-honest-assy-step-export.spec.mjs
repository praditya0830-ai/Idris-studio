/* E8 (16 Dec 2026, Tim solver): Export STEP of an open assembly is active and holds every named part.
 *
 * Briefs 85-92 showed Manage -> Export STEP doing nothing on an assembly (the ribbon checked for a part shape, which
 * is null when an assembly is opened on a fresh page), and the STEP file must carry one named product per part.
 * This spec opens a saved assembly with no part shape in memory, clicks Manage -> Export STEP, downloads the file
 * and checks that the three component names are in it.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-assy-step-export.spec.mjs
 */
import { readFile } from 'node:fs/promises';
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const CHROME = process.env.CHROME || null;
let pass = 0; const fails = [];
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch(CHROME
  ? { executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
  : { args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.asm, null, { timeout: 120000 });
await page.evaluate(async () => {
  try { localStorage.clear(); } catch (e) { /* storage */ }
  document.body.classList.remove('at-home');
  const hm = document.querySelector('#home'); if (hm) hm.remove();
  const I = window.__idris;
  I.tools.startPart();
  I.state.part = null;   /* no part shape is built or in memory, like an assembly opened on a fresh page */
  const mk = (cid, name, L, t) => ({ cid, src: 'part', name,
    part: { name, material: 'aluminium', features: [{ id: 'b' + cid, type: 'shape', p: { kind: 'box', L, W: 20, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] }, t, rz: 0 });
  I.state.assy2 = { id: 'a1', name: 'Bench', comps: [
    mk('c1', 'Housing', 40, [0, 0, 0]),
    mk('c2', 'Cover', 30, [0, 0, 10]),
    mk('c3', 'Spacer 1', 10, [0, 40, 0]),
  ], mates: [], findings: [], log: [] };
  await I.asm.rebuild(true);
});
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === 3 && a.info.every((x) => x.ok); }, null, { timeout: 120000 });

await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === 'Manage'); if (b) b.click(); });
await page.waitForTimeout(300);
const tool = await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'Export STEP');
  return b ? { disabled: !!b.disabled, aria: b.getAttribute('aria-disabled'), cls: b.className } : null; });
console.log('\nExport STEP button');
await check('Manage -> Export STEP is on screen and active for the open assembly', () => {
  ok(tool, 'Export STEP button not found');
  ok(tool.disabled === false && tool.aria !== 'true', JSON.stringify(tool));
  ok(/run/.test(tool.cls) && !/ na\b/.test(tool.cls), JSON.stringify(tool));
});

let download = null;
try {
  [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'Export STEP'); b.click(); }),
  ]);
} catch (e) { download = null; }
await page.waitForTimeout(400);
const chat = await page.evaluate(() => (document.querySelector('#chat') || {}).innerText || '');
console.log('\nSTEP download');
await check('clicking Export STEP downloads a .step file named after the assembly', async () => {
  ok(download, 'no download happened; chat: ' + chat.slice(-400));
  ok(/^Bench\.step$/.test(download.suggestedFilename()), 'file name: ' + download.suggestedFilename());
});
let step = '';
if (download) { const pth = await download.path(); step = await readFile(pth, 'utf8'); }
await check('the chat says all 3 components were written', () => {
  ok(/STEP downloaded: Bench\.step, 3 component\(s\)/.test(chat), chat.slice(-500));
});
await check('the STEP file holds every part with its own name', () => {
  ok(step.length > 100, 'empty STEP file');
  for (const n of ['Housing', 'Cover', 'Spacer 1']) ok(step.includes(n), `name ${n} not found in STEP (${step.length} bytes)`);
});
await check('the STEP file has three solids in assembly positions', () => {
  const solids = (step.match(/MANIFOLD_SOLID_BREP/g) || []).length;
  ok(solids === 3, 'MANIFOLD_SOLID_BREP count: ' + solids);
});
await check('no page error at any point', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
