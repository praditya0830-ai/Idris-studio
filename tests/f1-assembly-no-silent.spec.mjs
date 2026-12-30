/* F1 (13 Dec 2026): with an assembly open, no tool "does nothing". Muse's V8 test found Export STEP / STL / AP242,
 * Mass Properties, Section View, the drawing exports and Rename silent: each said "build a part first" into a
 * closed chat. Now the assembly exports and is weighed as an assembly, the tools that work on one part say so, and
 * an answer that lands in a hidden chat is also shown on the viewport.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html node tests/f1-assembly-no-silent.spec.mjs
 *
 * Needs no solver for STEP, STL and mass (the kernel runs in the page). AP242 needs the solver: without one it must
 * answer with the reason, never silently.
 */
import { readFileSync } from 'node:fs';
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const { chromium } = await import('playwright');
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
page.setDefaultTimeout(30000);
const errors = []; page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const downloads = []; page.on('download', (d) => downloads.push(d));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (cond, what) => { if (!cond) throw new Error(what); };

await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* storage */ } });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
const home = page.getByRole('button', { name: 'Open the workspace' });
if (await home.count()) { await home.first().click(); await page.waitForTimeout(900); }
await page.evaluate(() => { const b = document.querySelector('#lpTabLib'); if (b) b.click(); });
await page.waitForTimeout(300);
const newPart = page.locator('#tree').getByRole('button', { name: 'New part' }).first();
if (!(await newPart.isVisible().catch(() => false))) { await page.locator('#cTree').click().catch(() => {}); await page.waitForTimeout(500); }
await newPart.click({ timeout: 20000 });
await page.waitForSelector('#cadProps .pform', { timeout: 20000 });
await page.getByRole('button', { name: /Add & build/ }).first().click({ timeout: 20000 });
await page.waitForSelector('#cadLeft .pfn', { timeout: 120000 });
await page.waitForTimeout(800);

const tab = (n) => page.evaluate((x) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((y) => y.textContent.trim() === x); if (b) b.click(); return !!b; }, n);
const tool = (n) => page.evaluate((x) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((y) => y.textContent.trim() === x); if (b) b.click(); return !!b; }, n);
const lastMsg = () => page.evaluate(() => { const m = [...document.querySelectorAll('#chat .msg.ai')].pop(); return m ? m.innerText : ''; });
const msgs = () => page.evaluate(() => document.querySelectorAll('#chat .msg').length);

/* two copies of the part in one assembly, the second moved off the first */
await tab('Assembly'); await tool('Insert Component'); await page.waitForTimeout(1500);
await page.waitForFunction(() => window.__idris.state.assy2 && window.__idris.state.assy2.info && window.__idris.state.assy2.info.some((x) => x.ok), null, { timeout: 120000 });
const comps = await page.evaluate(() => window.__idris.state.assy2.comps.length);
check('an assembly is open with a built component and no part', () => ok(comps >= 1, `components ${comps}`));
const vol1 = await page.evaluate(() => window.__idris.state.assy2.info.filter((x) => x.ok).reduce((s, x) => s + x.vol, 0));

async function run(t, n) { const m0 = await msgs(), d0 = downloads.length; await tab(t); const found = await tool(n);
  await page.waitForTimeout(3500); return { found, msg: (await msgs()) > m0 ? await lastMsg() : '', dl: downloads.slice(d0) }; }

const step = await run('Manage', 'Export STEP');
check('Export STEP downloads the assembly as STEP', () => ok(step.dl.length === 1 && /\.step$/.test(step.dl[0].suggestedFilename()), `downloads ${step.dl.map((d) => d.suggestedFilename())}`));
if (step.dl[0]) { const txt = readFileSync(await step.dl[0].path(), 'utf8');
  check('the STEP file is a real STEP with one solid per component', () => { ok(/^ISO-10303-21;/.test(txt), 'no ISO-10303-21 header'); const n = (txt.match(/MANIFOLD_SOLID_BREP/g) || []).length; ok(n === comps, `solids ${n} vs components ${comps}`); }); }
check('Export STEP says what it wrote', () => ok(/STEP downloaded|STEP terunduh/.test(step.msg), step.msg.slice(0, 160)));

const stl = await run('Manage', 'Export STL');
check('Export STL downloads the assembly as STL', () => ok(stl.dl.length === 1 && /\.stl$/.test(stl.dl[0].suggestedFilename()), `downloads ${stl.dl.map((d) => d.suggestedFilename())}`));

const mass = await run('Evaluate', 'Mass Properties');
check('Mass Properties weighs the assembly with the kernel volume', () => { ok(/Assembly mass properties|Properti massa assembly/.test(mass.msg), mass.msg.slice(0, 160));
  ok(mass.msg.includes((vol1 / 1000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), `volume ${vol1} not in "${mass.msg.slice(0, 200)}"`); });

const sect = await run('Evaluate', 'Section View');
check('Section View says it cuts one part, not an assembly', () => ok(/one part|satu part/.test(sect.msg), sect.msg.slice(0, 160)));
const pdf = await run('Drawing', 'Export PDF / DXF');
/* intentional change, 29 Dec 2026 retest (Arya's queue: "assembly drawing + balloons tetap ditolak"): with an assembly
   open, the Drawing tab now makes the A3 assembly drawing (balloons + BOM) instead of refusing; it is still never silent */
check('Export PDF / DXF with an assembly open makes the assembly drawing and says so', () => ok(pdf.found && /Assembly drawing|Gambar assembly/.test(pdf.msg), `found ${pdf.found} "${pdf.msg.slice(0, 160)}"`));

const ap = await run('Manage', 'Export STEP AP242');
check('AP242 answers (a download, or the solver reason), never silence', () => ok(ap.dl.length === 1 || /AP242|step-ap242|solver|Solver|HTTP|fetch/i.test(ap.msg), `"${ap.msg.slice(0, 160)}"`));

/* the chat closed, as in the manual CAD layout: the answer must still be seen */
await page.evaluate(() => { const b = document.querySelector('#chatClose'); if (b) b.click(); });
await page.waitForTimeout(500);
const hidden = await page.evaluate(() => document.body.classList.contains('hide-chat'));
await run('Evaluate', 'Section View');
const toast = await page.evaluate(() => { const t = document.querySelector('#sayToast'); return t ? t.innerText : ''; });
check('with the chat closed the answer shows on the viewport', () => ok(hidden && /one part|satu part/.test(toast), `chat hidden ${hidden}, toast "${toast.slice(0, 120)}"`));
check('no page error', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
const failed = results.filter((r) => !r[0]);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
