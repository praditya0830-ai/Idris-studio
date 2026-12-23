/* Solver ↔ Studio wiring (23 Dec 2026, Tim solver): every solver endpoint that had no button now has one.
 * The solver is mocked with answers in the shapes the solver code returns (shaft_api, ai/engineer, design_ext,
 * physics/catalog, proven_designs, design_report, engine_routes, fea3d). Honest-UI: a refusal shows the solver's own
 * reason, a missing input is asked for, and nothing is filled in. */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(60000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const shaft = (d) => ({ ok: true, engine: 'ace-shaft-0.1', status: 'converged', method: 'Fatigue: DE-Goodman (Shigley ch.6-7)', material: { key: '4140_QT650', name: 'AISI 4140 Q&T 650C' },
  geometry: { length_mm: 114.5, segments: [{ x0_mm: 0, x1_mm: 46.5, dia_mm: d }, { x0_mm: 46.5, x1_mm: 94, dia_mm: d + 10 }], mass_kg: 0.617 },
  bearings: { A: { designation: '6305', life_h_at_reliability: 10291.6, reliability: 0.99, static_safety_s0: 15.26 }, B: { designation: '6305', life_h_at_reliability: 10291.6, reliability: 0.99, static_safety_s0: 15.26 } },
  sections: [{ name: 'gear seat', n_fatigue: 18.561, n_yield: 58.91 }], checks: { critical_speed: { value: 981122, limit: 12000, unit: 'rpm', pass: true } }, warnings: ['torque assumed steady'] });
const A = {
  '/design-shaft': (b) => (b.options.material === 'bad' ? [400, { ok: false, engine: 'ace-shaft-0.1', errors: ['material must be one of [...]'] }]
    : [200, { ok: true, engine: 'ace-shaft-0.1', center_distance_mm: 70, input_shaft: shaft(25), output_shaft: shaft(35) }]),
  '/engineer/solve': (b) => [200, { success: true, topic: 'bolt', claims: [{ id: 'bolt.torque', label: 'tightening torque', value: 52.1905, unit: 'N·m', formula: 'T = K·Fi·d', source: 'Shigley eq. 8-15' }],
    missing: [{ name: 'external load', unit: 'N', why: 'for the joint safety' }], ...(b.answer ? { verification: { ok: false, unverified: [{ value: 99.9, phrase: '99.9 MPa' }] } } : {}) }],
  '/design/target-check': () => [200, { success: true, target_check: { targets: [{ quantity: 'mass', stated: 'ringan', percent: '20' }], verdict: 'checkable', reason: 'mass follows volume × density', what_is_checkable: ['mass of the measured solid'] } }],
  '/catalog/hole': () => [200, { success: true, matches: [{ size: 'M8', kind: 'clearance', series: 'medium' }, { size: 'M10', kind: 'tap_drill' }] }],
  '/design/proven': () => [200, { success: true, designs: [{ key: 'k1', shape: 'bracket', brief: 'L bracket 50 kg', created: '2026-12-20T10:00:00Z', rounds: 2, uses: 3, steps: 7, checks: 5 }] }],
  '/design/reports': () => [200, { success: true, count: 1, reports: [{ id: 'rep-1', saved_at: '2026-12-21T09:30:00Z', topic: 'gearbox', message: 'gearbox 50 kW', report: { reason: 'housing too thin' } }] }],
  '/geometry/kernel': () => [200, { success: true, available: true, detail: 'OCP present: builds, STEP and round-trip can run' }],
  '/geometry/checks': () => [200, { success: true, checks: [{ id: 'solid.closed', what: 'one closed solid' }], note: 'a design failing any check is quarantined' }],
  '/fea3d/verify': () => [200, { worker: 'idris-fea', analyses: { joint: { validated: true, benchmarks: [{ name: 'tie', error_pct: 0.002 }] }, modal: { validated: false, reason: 'gate not run yet' } } }],
  '/model/build': () => [200, { success: true, final: { summary: { volume_mm3: 60000 }, checks: [{ id: 'solid.valid', ok: true }] }, regenerated: ['f1s', 'f1e'], reused: [] }],
  '/assembly/manifest': (b) => [200, { success: true, instances: b.assembly.tree.children.length, unique_geometry: 1, bom: [{ part: 'Plate_1', count: b.assembly.tree.children.length, mass_total: 0.2 }],
    checks: [{ id: 'assembly.mass_matches_bom', ok: true, detail: '0.2 kg over 2 instances' }, { id: 'assembly.under_triangle_budget', ok: true, detail: '0 of 800000 triangles' }] }],
};
const seen = [];
await page.route('**/*', async (r) => {
  const u = new URL(r.request().url()), k = Object.keys(A).find((p) => u.pathname.endsWith(p));
  if (k) {
    let body = {}; try { body = JSON.parse(r.request().postData() || '{}'); } catch (e) { /* GET */ }
    seen.push([k, body, u.search]); const [st, d] = A[k](body);
    return r.fulfill({ status: st, contentType: 'application/json', body: JSON.stringify(d) });
  }
  return /127\.0\.0\.1|localhost/.test(u.href) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.shaftDesignTool, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const T = (name) => page.evaluate((n) => window.__idris.tools[n](), name);
const txt = (sel) => page.evaluate((s) => (document.querySelector(s) || {}).innerText || '', sel);
const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(120); };

// ribbon
const rib = await page.evaluate(() => {
  const want = ['Shaft Design', 'Engineering Bench', 'Target Check', 'Hole → Bolt Size', 'Proven Designs & Reports', 'Rebuild on the Solver (OCCT)', 'Solver Status'];
  const all = [...document.querySelectorAll('[data-tool], .rbtn, button')].map((b) => b.getAttribute('data-tool') || b.textContent);
  return want.filter((w) => !document.body.innerHTML.includes(w));
});
check('every new tool is on the ribbon', () => ok(!rib.length, rib.join(', ')));

// shaft design
await T('shaftDesignTool'); await page.click('#shGo');
const shMiss = await txt('#shOut');
check('shaft design: missing inputs are asked for, nothing assumed', () => ok(/Give|Isi/.test(shMiss) && !seen.some((s) => s[0] === '/design-shaft'), shMiss));
for (const [id, v] of [['#shTorque', '20'], ['#shRpm', '6000'], ['#shDp', '28'], ['#shDg', '112'], ['#shB', '24.5'], ['#shM', '1.75']]) await page.fill(id, v);
await page.click('#shGo'); await page.waitForSelector('#shOut [data-shaft]');
const sh = await txt('#shOut'); const shBody = seen.find((s) => s[0] === '/design-shaft')[1];
check('shaft design posts the gear stage to /design-shaft', () => ok(shBody.gear_stage.input_torque_Nm === 20 && shBody.gear_stage.module_mm === 1.75 && shBody.options.material === '4140_QT650', JSON.stringify(shBody)));
check('shaft design shows both shafts, bearings, life and safety', () => ok(/6305/.test(sh) && /10[.,]?29[12]/.test(sh) && /18[.,]56/.test(sh) && /70[.,]00 mm/.test(sh) && /(Input|Poros input)/.test(sh), sh));
await esc();

// engineering bench
await T('engBenchTool'); await page.fill('#ebQ', 'torsi baut M10 8.8'); await page.fill('#ebA', 'torsi 52.19 N·m, 99.9 MPa'); await page.click('#ebGo'); await page.waitForSelector('#ebClaims');
const eb = await txt('#ebOut');
check('engineering bench shows the formula, the source, what is missing and the unverified number', () => ok(/T = K·Fi·d/.test(eb) && /Shigley/.test(eb) && /external load/.test(eb) && /99\.9/.test(eb), eb));
await esc();

// target check, hole size
await T('targetCheckTool'); await page.fill('#tcQ', 'ringan 20%'); await page.click('#tcGo'); await page.waitForSelector('#tcVerdict');
const tc = await txt('#tcOut');
check('target check sends the sentence and shows verdict and reason', () => ok(/q=ringan/.test(decodeURIComponent(seen.find((s) => s[0] === '/design/target-check')[2])) && /checkable/.test(tc) && /volume × density/.test(tc), tc));
await esc();
await T('holeSizeTool'); await page.fill('#hsD', '9'); await page.click('#hsGo'); await page.waitForSelector('#hsList');
const hs = await txt('#hsOut');
check('hole size lists clearance series and tap drill', () => ok(/M8/.test(hs) && /medium/.test(hs) && /M10/.test(hs) && /d=9/.test(seen.find((s) => s[0] === '/catalog/hole')[2]), hs));
await esc();

// proven designs and reports
await T('provenReportsTool'); await page.waitForSelector('#prList');
const pr = await txt('#prOut'); await page.click('#prReports'); await page.waitForSelector('#repList'); const rp = await txt('#prOut');
check('proven designs and failed reports are listed', () => ok(/bracket/.test(pr) && /5/.test(pr) && /housing too thin/.test(rp) && /gearbox 50 kW/.test(rp), pr + ' || ' + rp));
await esc();

// solver status + ccx gate
await T('serverStatusTool'); await page.waitForSelector('#ssKernel'); await page.waitForSelector('#ssOut [data-fea]');
const ss = await txt('#ssOut');
check('solver status shows kernel, checks and the CalculiX gate per analysis', () => ok(/OCCT/.test(ss) && /solid\.closed/.test(ss) && /joint/.test(ss) && /gate not run yet/.test(ss), ss));
await esc();
await page.evaluate(() => window.__idris.tools.ccxStudiesTool()); await page.click('#ccxVerify'); await page.waitForSelector('#ccxOut [data-fea]');
const cg = await txt('#ccxOut');
check('CalculiX Studies has a gate check button', () => ok(/joint/.test(cg) && /0[.,]002/.test(cg), cg));
await esc();

// rebuild on the solver
await page.evaluate(() => { window.__idris.state.part = { name: 'Plate', material: 'steel', features: [{ type: 'shape', p: { kind: 'box', L: 100, W: 60, H: 10 } }] }; });
await T('serverRebuildTool'); await page.waitForSelector('#srChecks');
const sr = await txt('#srOut'); const mb = seen.find((s) => s[0] === '/model/build')[1];
check('rebuild sends the feature graph to /model/build and shows the solver volume and checks', () => ok(mb.model && mb.model.features.some((x) => x.op === 'extrude') && /60[ .,]?000/.test(sr) && /solid\.valid/.test(sr), JSON.stringify(mb).slice(0, 200) + ' || ' + sr));
await esc();

// assembly manifest
await page.evaluate(() => { const part = { name: 'Plate', material: 'steel', features: [] };
  window.__idris.state.assy2 = { comps: [{ cid: 'c1', src: 'part', part, name: 'Plate', t: [0, 0, 0], rz: 0 }, { cid: 'c2', src: 'part', part, name: 'Plate', t: [0, 0, 10], rz: 90 }],
    info: [{ cid: 'c1', ok: true, vol: 12738.85 }, { cid: 'c2', ok: true, vol: 12738.85 }] }; });
const tree = await page.evaluate(() => window.__idris.tools.asmTree().tree);
check('the assembly tree has one instance per component and one part for equal geometry', () => ok(tree.tree.children.length === 2 && tree.tree.children[0].part === tree.tree.children[1].part && tree.tree.children[1].transform.rotate[3] === 90, JSON.stringify(tree)));
await page.evaluate(() => { const o = document.createElement('div'); o.id = 'amTest'; document.body.append(o); return window.__idris.tools.asmServerCheck(o); });
const am = await txt('#amTest');
check('the solver manifest shows instances, mass check and its BOM', () => ok(/2 \/ 1/.test(am) && /mass_matches_bom/.test(am) && /Plate_1/.test(am), am));

// errors are the solver's own words
A['/design-shaft'] = () => [400, { ok: false, engine: 'ace-shaft-0.1', errors: ['material must be one of [4140_QT650, ...]'] }];
await T('shaftDesignTool'); for (const [id, v] of [['#shTorque', '20'], ['#shRpm', '6000'], ['#shDp', '28'], ['#shDg', '112'], ['#shB', '24.5'], ['#shM', '1.75']]) await page.fill(id, v);
await page.click('#shGo'); await page.waitForSelector('#shErr'); const she = await txt('#shErr');
check('a solver refusal shows its own reason', () => ok(/material must be one of/.test(she), she));
await esc();
A['/model/build'] = () => [503, { success: false, error: 'kernel_unavailable', detail: 'this server has no cadquery-ocp, so no solid can be built' }];
await T('serverRebuildTool'); await page.waitForSelector('#srNoKernel'); const nk = await txt('#srOut');
check('no kernel on the solver is said plainly', () => ok(/no cadquery-ocp/.test(nk), nk));
await esc();

// solid model row in the shop card
const row = await page.evaluate(() => { const r = { solid: { available: true, ok: true, parts: [{ name: 'Housing', kind: 'housing', download_url: '/download/a.stl' }], combined: { download_url: '/download/all.stl' },
  step: { download_url: '/download/x.step' }, drawings: [{ sheet: 'housing', title: 'Housing', download_url: '/download/h.svg' }, { sheet: 'shaft_1', title: 'Input shaft', download_url: '/download/s.svg' }],
  ap242: [{ part: 'housing', ok: true, filename: 'housing_ap242.step', download_url: '/download/h.step' }, { part: 'shaft_2', ok: false, error: 'Refused: seat not found' }] } };
  const el = window.__idris.tools.solidRow(r); document.body.append(el); return el.innerText; });
check('shop card lists solid drawings, exact STEP, AP242, and an AP242 refusal', () => ok(/Input shaft/.test(row) && /AP242 housing/.test(row) && /seat not found/.test(row) && /(Exact STEP|STEP eksak)/.test(row), row));
const row0 = await page.evaluate(() => window.__idris.tools.solidRow({}).innerText);
check('without a solid model the card offers to build it', () => ok(/Solid model|Model solid/.test(row0), row0));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nwire-solver-23des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
