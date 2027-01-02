/* Muse queue 2 Jan 2027, item 3 (weldment, surface, piping depth), from her 28–30 Dec manual tests. Muse's exact design
 * files are not in the Project; each case rebuilds what her report gives, and the checks read the kernel numbers.
 *  W1  designs 11/12: a member along a spline was refused ("no straight line to run a member along").
 *  P3  a DN50 flange weighed 1 028.0 g in the default Aluminium; design 88 drawing 10 888 g vs 20.749 kg steel route.
 *  P6  design 90: routes clashing 11 932.2 mm³ in one part, yet Interference said it needs two parts.
 *  S4  helmet design 23: the revolve reply "keep the profile clear of the axis" made her leave 16 mm (a hole at the
 *      top); touching the axis works, crossing it is what fails, and the reply now says so. */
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
/* a new part starts in the default material, as the engineer's does */
const build = async (features, name = 'P') => { await page.evaluate(([fs, n]) => window.__idris.openPart({ id: 'i3-' + Math.random().toString(36).slice(2, 7), name: n, material: 'aluminium', features: fs }), [features, name]); await idle();
  return page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo(); return { vol: i ? i.vol : null, mass: i ? i.mass : null, mat: p.material, feats: p.features.map((x) => ({ t: x.type, err: x.err || null, note: x.note || '', pipe: x.pipe ? { mass: x.pipe.mass, clashes: x.pipe.clashes } : undefined, cut: x.cut })) }; }); };
const lastMsgs = (k = 3) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText).join('\n'), k);
const Ln = (a, b) => ({ id: 'l' + Math.random().toString(36).slice(2, 6), t: 'line', a, b, c: 0 });
const sk = (E, plane = 'XY', id = 's') => ({ id, type: 'sketch', p: { prof: 'ents', plane, at: 'value', off: 0, u: 0, v: 0, ents: E, rels: [], dims: [] } });

/* W1 drawbar: a spline, CHS 42.4 × 3.2 along it */
const spl = await build([sk([{ id: 'sp', t: 'spline', pts: [[0, 0], [300, 100], [600, 0], [900, -100]], c: 0 }]), { id: 'm', type: 'member', p: { profile: 'CHS 42.4x3.2', trim: 'none', op: 'add' } }], 'Drawbar');
const m1 = spl.feats.find((x) => x.t === 'member');
console.log('W1', JSON.stringify({ err: m1.err, note: m1.note, cut: m1.cut, vol: spl.vol, mass: spl.mass, mat: spl.mat }));
check('W1 a member runs along a spline (CHS 42.4×3.2, drawbar): built, no error', () => ok(!m1.err && spl.vol > 0, m1.err || 'no volume'));
const A = Math.PI / 4 * (42.4 ** 2 - (42.4 - 6.4) ** 2);
const splLen = await page.evaluate(() => { /* the spline's own length: the centripetal Catmull-Rom the sketch draws, sampled finely in the page */
  const P = [[0, 0], [300, 100], [600, 0], [900, -100]], n = P.length, at = (i) => P[Math.max(0, Math.min(n - 1, i))], td = (u, v) => Math.sqrt(Math.max(1e-12, Math.hypot(v[0] - u[0], v[1] - u[1]))); let L0 = 0;
  for (let i = 0; i < n - 1; i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2), d0 = i === 0 ? 0 : td(p0, p1), d1 = td(p1, p2), d2 = i === n - 2 ? 0 : td(p2, p3);
    const m1 = [0, 1].map((k) => d0 > 0 ? d1 * ((p1[k] - p0[k]) / d0 - (p2[k] - p0[k]) / (d0 + d1) + (p2[k] - p1[k]) / d1) : (p2[k] - p1[k])), m2 = [0, 1].map((k) => d2 > 0 ? d1 * ((p2[k] - p1[k]) / d1 - (p3[k] - p1[k]) / (d1 + d2) + (p3[k] - p2[k]) / d2) : (p2[k] - p1[k]));
    const c1 = [p1[0] + m1[0] / 3, p1[1] + m1[1] / 3], c2 = [p2[0] - m2[0] / 3, p2[1] - m2[1] / 3]; let prev = p1;
    for (let j = 1; j <= 2000; j++) { const t = j / 2000, u = 1 - t, q = [0, 1].map((k) => u * u * u * p1[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * p2[k]); L0 += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; } } return L0; });
check(`W1 …its cut-list length = kernel volume ÷ section area = the spline's own length ${splLen.toFixed(1)} mm (±0.5 %)`, () => ok(m1.cut && near(m1.cut[0].len, spl.vol / A, 0.5) && near(m1.cut[0].len, splLen, splLen * 0.005), JSON.stringify({ cut: m1.cut, splLen })));
check('W1 …and it is steel (EN 10219 profile), mass = volume × 7.85', () => ok(spl.mat === 'steel' && near(spl.mass, spl.vol * 7.85e-3, 1), JSON.stringify({ mat: spl.mat, mass: spl.mass, vol: spl.vol })));
/* W1 …and a square tube along the same spline keeps its section (length by volume ÷ area equals the curve's length) */
const spl2 = await build([sk([{ id: 'sp', t: 'spline', pts: [[0, 0], [300, 100], [600, 0], [900, -100]], c: 0 }]), { id: 'm', type: 'member', p: { profile: 'SHS 40x40x3', trim: 'none', op: 'add' } }], 'Drawbar SHS');
const mS = spl2.feats.find((x) => x.t === 'member');
check(`W1 SHS 40×40×3 along the same spline: length ${mS.cut && mS.cut[0].len.toFixed(1)} mm = the spline's ${splLen.toFixed(1)} mm (±0.5 %)`, () => ok(!mS.err && mS.cut && near(mS.cut[0].len, splLen, splLen * 0.005), JSON.stringify({ err: mS.err, cut: mS.cut })));
/* W1 roll cage hoop: line + arc + line (a CHS hoop on XZ) */
const hoop = await build([sk([Ln([-400, 0], [-400, 600]), { id: 'ar', t: 'arc', s: [-400, 600], m: [0, 1000], e: [400, 600], c: 0 }, Ln([400, 600], [400, 0])], 'XZ'), { id: 'm', type: 'member', p: { profile: 'CHS 42.4x3.2', trim: 'none', op: 'add' } }], 'Roll cage hoop');
const m2 = hoop.feats.find((x) => x.t === 'member');
const arcLen = 400 * Math.PI, hand = 600 + 600 + arcLen;
console.log('W1 hoop', JSON.stringify({ err: m2.err, note: m2.note, len: m2.cut && m2.cut[0].len, hand }));
check(`W1 roll-cage hoop (2 legs 600 + arc R400 on XZ) is one CHS member, length ${hand.toFixed(1)} mm by hand`, () => ok(!m2.err && m2.cut && near(m2.cut[0].len, hand, 2), JSON.stringify({ err: m2.err, cut: m2.cut })));
const rect = await build([sk([Ln([-560, -390], [560, -390]), Ln([560, -390], [560, 390]), Ln([560, 390], [-560, 390]), Ln([-560, 390], [-560, -390])]), { id: 'm', type: 'member', p: { profile: 'SHS 40x40x3', trim: 'miter', op: 'add' } }]);
const m3 = rect.feats.find((x) => x.t === 'member');
check('W1 …(4 members, cut list 1160/780/1120/740)', () => ok(!m3.err && m3.cut.length === 4 && JSON.stringify(m3.cut.map((c) => +c.len.toFixed(1))) === '[1160,780,1120,740]', JSON.stringify(m3.cut && m3.cut.map((c) => c.len))));

/* P3 piping parts are steel */
const route = await build([{ id: 's3', type: 'sketch', p: { prof: '3d', pts3: '0,0,0; 1000,0,0; 1000,500,0' } }, { id: 'r', type: 'piperoute', p: { sketch: 's3', dn: 'DN50', rf: 1.5, ends: 'plain' } }], 'Route 88');
const r1 = route.feats.find((x) => x.t === 'piperoute');
console.log('P3', JSON.stringify({ mat: route.mat, mass: route.mass, pipe: r1.pipe }));
check('P3 a part with a DN50 route is steel, and its mass equals the route\'s steel mass (no two masses on one screen)', () => ok(route.mat === 'steel' && near(route.mass / 1000, r1.pipe.mass, 0.01), JSON.stringify({ mat: route.mat, mass: route.mass, route: r1.pipe.mass })));
const fl = await build([{ id: 'f', type: 'pipefit', p: { kind: 'flange', dn: 'DN50', axis: 'X', x: 0, y: 0, z: 0 } }], 'Flange');
check(`P3 the DN50 PN16 flange is steel: ${fl.mass && fl.mass.toFixed(1)} g = ${fl.vol && fl.vol.toFixed(0)} mm³ × 7.85 (was 1 028.0 g in aluminium)`, () => ok(fl.mat === 'steel' && near(fl.mass, fl.vol * 7.85e-3, 1), JSON.stringify({ mat: fl.mat, mass: fl.mass })));

/* P6 two crossing routes in one part: the Interference Detection button */
await build([{ id: 'a', type: 'sketch', p: { prof: '3d', pts3: '0,0,0; 1000,0,0' } }, { id: 'r1', type: 'piperoute', p: { sketch: 'a', dn: 'DN50', rf: 1.5, ends: 'plain' } },
  { id: 'b', type: 'sketch', p: { prof: '3d', pts3: '500,-400,0; 500,400,0' } }, { id: 'r2', type: 'piperoute', p: { sketch: 'b', dn: 'DN50', rf: 1.5, ends: 'plain' } }], 'Routes 90');
const cl = await page.evaluate(() => window.__idris.manual.part().features.filter((x) => x.type === 'piperoute').map((x) => x.pipe && x.pipe.clashes));
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === 'Assembly').click()); await page.waitForTimeout(300);
const ib = page.locator('#xrib .xr-t', { hasText: /^Interference Detection|^Check Interference|^Interference/ }).first();
const ibn = await ib.count(); if (ibn) { await ib.click(); await page.waitForTimeout(1500); }
const said = await lastMsgs(2);
console.log('P6', JSON.stringify({ cl, ibn, said: said.slice(-400) }));
check('P6 Interference Detection in a part with clashing routes gives the clash and its volume, not "needs two parts"', () => ok(ibn && /Interference in this part, between its pipe routes/.test(said) && /mm³/.test(said) && !/needs at least two parts/.test(said.split('\n').pop()), said.slice(-300)));

/* S4 revolve: touching the axis builds; crossing it says so */
const touch = await build([{ id: 's', type: 'sketch', p: { prof: 'rect', plane: 'XZ', at: 'value', off: 0, u: 20, v: 50, W: 40, Hh: 100 } }, { id: 'r', type: 'revolve', p: { axis: 'Z', angle: 360, op: 'add' } }]);
check('S4 a profile touching the Z axis revolves: Ø80 × 100 = 502 654.8 mm³', () => ok(near(touch.vol, Math.PI * 1600 * 100, 0.5), String(touch.vol)));
const cross = await build([{ id: 's', type: 'sketch', p: { prof: 'circle', plane: 'XZ', at: 'value', off: 0, u: 0, v: 100, D: 200 } }, { id: 'r', type: 'revolve', p: { axis: 'Z', angle: 360, op: 'add' } }]);
const ce = (cross.feats.find((x) => x.t === 'revolve') || {}).err || '';
check('S4 a profile crossing the axis is refused with the reason and the way (half on one side; touching is fine)', () => ok(/crosses the Z axis \(it spans -100(\.0)? to 100(\.0)? mm across it\)/.test(ce) && /an edge lying on the axis is fine/.test(ce), ce));
const dome = await build([sk([{ id: 'a1', t: 'arc', s: [100, 0], m: [100 * Math.SQRT1_2, 100 * Math.SQRT1_2], e: [0, 100], c: 0 }, Ln([0, 100], [0, 0]), Ln([0, 0], [100, 0])], 'XZ'), { id: 'r', type: 'revolve', p: { axis: 'Z', angle: 360, op: 'add' } }]);
console.log('S4 dome', JSON.stringify({ vol: dome.vol, err: (dome.feats.find((x) => x.t === 'revolve') || {}).err }));
check('S4 …a quarter circle with its edge on the axis makes the dome with no hole: ⅔·π·R³ for R 100 = 2 094 395.1 mm³', () => ok(near(dome.vol, 2 / 3 * Math.PI * 1e6, 5), String(dome.vol)));

console.log('page errors:', errs.length ? errs.slice(0, 5) : 'none');
const failed = results.filter((r) => !r[0]).length;
console.log(`muse-2jan-item3: ${results.length - failed}/${results.length} passed`);
await browser.close(); process.exit(failed ? 1 : 0);
