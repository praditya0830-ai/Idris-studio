/* 30 Dec 2026 retest, item 4: a single heavy kernel call (the Volute Casing loft, ~11 s; the Blade Ring hub fuse) froze the
 * page and Stop only acted between steps. Those calls now run in the second kernel (a worker); the page keeps answering,
 * the progress line counts the seconds, and Stop ends the call in the middle. Measured here:
 *   - the longest gap of a 50 ms page timer while the Volute builds (the freeze), and the volume against the page's own
 *     builder (92 494.28 mm³ for the defaults, measured before this change);
 *   - a real mouse click on Stop while the loft runs: the rebuild stops within 1 s of the click, says where, keeps the
 *     view, clears the numbers; the same for the Blade Ring hub fuse. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const idle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 }); };
const watch = () => page.evaluate(() => { window.__gaps = []; window.__lastT = performance.now(); clearInterval(window.__gi);
  window.__gi = setInterval(() => { const t = performance.now(); window.__gaps.push(t - window.__lastT); window.__lastT = t; }, 50); });
const maxGap = () => page.evaluate(() => { clearInterval(window.__gi); return Math.max(...window.__gaps); });
const mark = () => page.evaluate(() => (document.querySelector('#doneMark') || {}).textContent || '');

/* warm the second kernel once (its first start loads the kernel files, off the page's thread) */
const vd = await page.evaluate(() => window.__idris.tools.featDefaults('volute'));
await page.evaluate((p) => window.__idris.openPart({ id: 'rw-warm', name: 'Warm', material: 'steel', features: [{ id: 'v', type: 'volute', p }] }), vd); await idle();

/* 1. the Volute builds in the worker: freeze and volume */
await watch();
await page.evaluate((p) => window.__idris.openPart({ id: 'rw-vol', name: 'Volute', material: 'steel', features: [{ id: 'v', type: 'volute', p }] }), vd);
let sawProgress = '';
for (let i = 0; i < 400; i++) { const m = await mark(); if (/second kernel/.test(m)) { sawProgress = m; break; } if (!(await page.evaluate(() => window.__idris.tools.partBusy()))) break; await page.waitForTimeout(50); }
await idle();
const gap = await maxGap();
const vol = await page.evaluate(() => { const i = window.__idris.partInfo(), f = window.__idris.manual.part().features[0]; return { vol: i && i.vol, mass: i && i.mass, err: f.err }; });
check('Volute: the progress line says the loft runs in the second kernel, with seconds', () => ok(/volute loft in the second kernel · \d+ s/.test(sawProgress), sawProgress));
check(`Volute: the page never froze longer than 1.5 s while it built (longest gap ${(gap / 1000).toFixed(2)} s; it was ~11 s)`, () => ok(gap < 1500, String(gap)));
check('Volute: the volume is the same as the page builder made (92 494.28 mm³ ± 0.05 %)', () => ok(!vol.err && Math.abs(vol.vol - 92494.28) <= 92494.28 * 5e-4 && vol.mass > 0, JSON.stringify(vol)));

/* 2. Stop in the middle of the volute loft, with the real mouse */
const big = { ...vd, d1: 60, out: 120 };
await page.evaluate((p) => window.__idris.openPart({ id: 'rw-stop', name: 'Volute big', material: 'steel', features: [{ id: 'v', type: 'volute', p }] }), big);
await page.waitForFunction(() => /second kernel/.test((document.querySelector('#doneMark') || {}).textContent || ''), null, { timeout: 120000 });
const btn = await page.$('[data-idris-action="rebuild-cancel"]'), bb = btn && await btn.boundingBox();
const t0 = Date.now(); if (bb) { await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); }
await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 60000 });
const stopMs = Date.now() - t0;
const st = await page.evaluate(() => ({ box: !!document.querySelector('[data-idris-rebuild="stopped"]'), msg: ((document.querySelector('#rebuildStopped') || {}).innerText || ''), info: window.__idris.partInfo(), mark: (document.querySelector('#doneMark') || {}).textContent }));
check(`Stop clicked during the loft ends the rebuild in the middle of the call (${stopMs} ms after the click)`, () => ok(bb && st.box && stopMs < 1500, JSON.stringify({ stopMs, st })));
check('…it says it stopped at step 1 of 1 (volute) and clears the numbers', () => ok(/Stopped at step 1 of 1/.test(st.msg) && !st.info && /stopped/i.test(st.mark), JSON.stringify(st)));

/* 3. the same Stop in the middle of the Blade Ring hub fuse */
const bdef = await page.evaluate(() => window.__idris.tools.featDefaults('blades'));
await page.evaluate((p) => window.__idris.openPart({ id: 'rw-bl', name: 'Blades', material: 'steel', features: [{ id: 'b', type: 'blades', p: { ...p, n: 36 } }] }), bdef);
await page.waitForFunction(() => /joining 36 blades/.test((document.querySelector('#doneMark') || {}).textContent || ''), null, { timeout: 120000 });
await page.waitForTimeout(600);
const b2 = await (await page.$('[data-idris-action="rebuild-cancel"]')).boundingBox(); const t1 = Date.now();
await page.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2);
await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 60000 });
const stop2 = Date.now() - t1, st2 = await page.evaluate(() => !!document.querySelector('[data-idris-rebuild="stopped"]'));
check(`Blade Ring: Stop during the hub fuse ends it in the middle (${stop2} ms after the click)`, () => ok(st2 && stop2 < 1500, String(stop2)));

/* 4. after a stop the next rebuild works again (the worker is started anew) */
await page.evaluate((p) => window.__idris.openPart({ id: 'rw-again', name: 'Volute again', material: 'steel', features: [{ id: 'v', type: 'volute', p }] }), vd); await idle();
const again = await page.evaluate(() => { const i = window.__idris.partInfo(); return i && i.vol; });
check('after a Stop the next rebuild builds normally (same volume)', () => ok(Math.abs(again - 92494.28) <= 92494.28 * 5e-4, String(again)));

check('no page errors', () => ok(errs.length === 0, errs.slice(0, 3).join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`rebuild-worker-30des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
