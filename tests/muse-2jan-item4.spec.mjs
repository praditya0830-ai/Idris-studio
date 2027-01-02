/* Muse queue 2 Jan 2027, item 4 (plain-language briefs). Muse's ten briefs have not been run yet; they go through the
 * design AI (live LLM on the solver), which cannot be called from a test. This spec checks, with the kernel, the tool
 * each brief needs that was missing. Brief 1, "weldment rangka meja 1200x600x750 sudut 45 profil 40x40x3": a table
 * frame with 45° mitred corners. Before: the Ends choice had only butt joints, so no mitre could be made. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const idle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 }); };
const Ln = (a, b) => ({ id: 'l' + Math.random().toString(36).slice(2, 6), t: 'line', a, b, c: 0 });
/* the engineer's way: Weldments → Structural Member, Ends = Mitre, in the form */
await page.evaluate(() => window.__idris.openPart({ id: 'i4-table', name: 'Table frame', material: 'aluminium', features: [{ id: 's', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 750, u: 0, v: 0,
  ents: [[-580, -280], [580, -280], [580, 280], [-580, 280]].map((a, i, c) => ({ id: 'e' + i, t: 'line', a, b: c[(i + 1) % 4], c: 0 })), rels: [], dims: [] } }] })); await idle();
const opts = await page.evaluate(() => window.__idris.tools.featDefaults ? 1 : 0);
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === 'Weldments').click()); await page.waitForTimeout(300);
await page.locator('#xrib .xr-t', { hasText: /^Structural Member/ }).first().click(); await page.waitForTimeout(600);
const trimSel = page.locator('#cadProps select').filter({ has: page.locator('option[value="mitre"]') }).first();
const hasMitre = await trimSel.count();
check('Structural Member offers Ends = Mitre in its form', () => ok(hasMitre === 1, String(hasMitre)));
if (hasMitre) await trimSel.selectOption('mitre');
const addBtn = page.locator('[data-idris-action="form-ok"]').first(); if (await addBtn.count()) await addBtn.click();
await idle();
const r = await page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo(), m = p.features.find((x) => x.type === 'member'); return { vol: i && i.vol, mass: i && i.mass, mat: p.material, err: m && m.err, note: m && m.note, cut: m && m.cut && m.cut.map((c) => ({ len: +c.len.toFixed(3), mitre: c.mitre })) }; });
console.log('MITRE', JSON.stringify(r));
const A = 40 * 40 - 34 * 34;
check('the top frame (centreline 1160 × 560, so 1200 × 600 outside) is 4 SHS 40×40×3 members, mitred 45° at both ends', () => ok(!r.err && r.cut && r.cut.length === 4 && r.cut.every((c) => c.mitre && c.mitre.length === 2 && c.mitre.every((d) => near(d, 45, 1e-6))), JSON.stringify(r)));
check('…cut list long point to long point: 2 × 1200.0 and 2 × 600.0 mm', () => ok(r.cut && JSON.stringify(r.cut.map((c) => c.len).sort((a, b) => a - b)) === '[600,600,1200,1200]', JSON.stringify(r.cut)));
check(`…kernel volume = A × centreline length = ${A} × 3440 = ${A * 3440} mm³ (mitres meet, nothing overlaps or is missing)`, () => ok(near(r.vol, A * 3440, 1), String(r.vol)));
check('…steel (EN 10219), mass = volume × 7.85', () => ok(r.mat === 'steel' && near(r.mass, r.vol * 7.85e-3, 1), JSON.stringify({ mat: r.mat, mass: r.mass })));
check('…and the note says mitred 45°, long point to long point', () => ok(/Mitred: 4 corner\(s\) cut at 45(\.0)?°/.test(r.note || ''), r.note));
/* a corner that is not square: 120° */
await page.evaluate(() => window.__idris.openPart({ id: 'i4-v', name: 'V', material: 'steel', features: [{ id: 's', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ents: [{ id: 'a', t: 'line', a: [0, 0], b: [500, 0], c: 0 }, { id: 'b', t: 'line', a: [500, 0], b: [500 + 500 * Math.cos(Math.PI / 3), 500 * Math.sin(Math.PI / 3)], c: 0 }], rels: [], dims: [] } }, { id: 'm', type: 'member', p: { profile: 'SHS 40x40x3', trim: 'mitre', op: 'add' } }] })); await idle();
const v = await page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo(), m = p.features.find((x) => x.type === 'member'); return { vol: i && i.vol, cut: m && m.cut && m.cut.map((c) => ({ len: +c.len.toFixed(3), mitre: c.mitre })), err: m && m.err }; });
console.log('V120', JSON.stringify(v));
check('a 120° corner is mitred at 30° on each member, volume = A × 1000 mm of centreline', () => ok(!v.err && v.cut.every((c) => c.mitre && near(c.mitre[0], 30, 1e-6)) && near(v.vol, A * 1000, 1), JSON.stringify(v)));
console.log('page errors:', errs.length ? errs.slice(0, 5) : 'none');
const failed = results.filter((x) => !x[0]).length;
console.log(`muse-2jan-item4: ${results.length - failed}/${results.length} passed`);
await browser.close(); process.exit(failed ? 1 : 0);
