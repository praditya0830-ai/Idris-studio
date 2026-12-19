/* PR M (19 Dec 2026): brief -> materialResolved binding + sourced catalog rows.
 *
 * Briefs 3/74 EN AW-6082 T6 / AlMgSi 1 F31, 9 bronze, 10 45 steel, 11/62 C45, 76 4140 used to build
 * with a silent default (6061/brass/S235); 77 unobtainium got aluminium's density. Now the brief's
 * material binds to its own catalog row (density labelled catalog:<source>, strength standard:<name>),
 * bronze binds assumed CuSn8, 4140 binds 42CrMo4 +QT assumed, and unobtainium stays unknown:
 * Mass not_checked in Properties AND in the Checks bar, with the reason naming it.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-material-pr-m.spec.mjs
 */
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const URL = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const CHROME = process.env.CHROME || null;
let pass = 0; const fails = [];
const check = (name, fn) => {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch(CHROME
  ? { executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
  : { args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

const buildWithBrief = (brief) => page.evaluate(async (t) => {
  const I = window.__idris;
  I.state.part = { name: 'pr-m box', material: 'aluminium', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
  I.exec.brief(t);
  await I.tools.rebuildPart(true);
  for (let i = 0; i < 600; i++) {
    const info = I.partInfo() || {};
    if (info.vol > 0) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 300));
}, brief);

const read = () => page.evaluate(() => {
  const scope = document.querySelector('.lpprops') || document.querySelector('#cadProps');
  const rows = scope ? [...scope.querySelectorAll('.lprow')] : [];
  const lab = (r) => (((r.querySelector('b') || {}).textContent) || '').trim();
  const one = (re) => { const r = rows.find((q) => re.test(lab(q))); return r ? {
    value: ((r.querySelector('span') || {}).textContent || '').trim(),
    src: ((r.querySelector('em') || {}).textContent || '').trim(),
    mass: r.getAttribute('data-mass') } : null; };
  const ck = document.querySelector('#cchecks');
  const massCheck = ck ? ck.querySelector('[data-mass-check]') : null;
  return { material: one(/^(Material|Bahan)$/i), mass: one(/^(Mass|Massa)$/i),
    text: scope ? (scope.innerText || '').replace(/\s+/g, ' ').trim() : '',
    checks: ck ? (ck.innerText || '').replace(/\s+/g, ' ').trim() : '',
    massCheckState: massCheck ? massCheck.getAttribute('data-mass-check') : null,
    part: { material: window.__idris.state.part.material,
      resolved: window.__idris.state.part.materialResolved || null } };
});

/* box 40x30x10 = 12 cm3 */
const cases = [
  ['brief 3 EN AW-6082 T6', 'A U-channel 150 mm long, 50 mm wide, 20 mm deep, 2 mm wall, EN AW-6082 T6.',
    /EN AW-6082 T6/, /32[.,]5\s*g/, 'en_aw_6082_t6', 2710],
  ['brief 74 AlMgSi 1 F31', 'Enclosure AlMgSi 1 F31 80x50x30 dinding 2 mm.',
    /EN AW-6082 T6/, /32[.,]5\s*g/, 'en_aw_6082_t6', 2710],
  ['brief 9 bronze assumed CuSn8', 'A bushing Ø25 ID, Ø30 OD, 25 mm long, bronze.',
    /bronze.*CuSn8.*assumed/i, /105[.,]5\s*g/, 'bronze_cusn8', 8790],
  ['brief 10 45 steel -> C45', 'A shaft Ø20 x 200 mm with a 6 x 6 mm keyway 40 mm long, 45 steel.',
    /C45/, /94[.,]2\s*g/, 'c45', 7850],
  ['brief 11 C45', 'A stepped shaft Ø30 to Ø20, 250 mm long, 50 mm step, C45.',
    /C45/, /94[.,]2\s*g/, 'c45', 7850],
  ['brief 76 4140 -> 42CrMo4 +QT assumed', 'Shaft 4140 Ø25x150.',
    /42CrMo4.*4140.*\+QT assumed/, /94[.,]2\s*g/, '42crmo4', 7850],
];
for (const [name, brief, matRe, massRe, key, rho] of cases) {
  console.log('\n' + name);
  await buildWithBrief(brief);
  const got = await read();
  check('material binds to its own catalog row', () => {
    ok(got.part.material === key, 'part.material=' + got.part.material);
    ok(got.part.resolved && got.part.resolved.density_kg_m3 === rho,
      'resolved=' + JSON.stringify(got.part.resolved));
    ok(matRe.test(got.material.value + ' ' + got.material.src),
      'material row: ' + JSON.stringify(got.material));
    ok(!/6061|CW614N|Structural steel S235/.test(got.material.value),
      'borrowed another row: ' + got.material.value);
  });
  check('mass uses the sourced density, in Properties and Checks', () => {
    ok(got.mass.mass === 'ok' && massRe.test(got.mass.value),
      'mass row: ' + JSON.stringify(got.mass));
    ok(got.massCheckState === 'ok' && massRe.test(got.checks),
      'checks bar: ' + got.checks.slice(0, 300));
  });
}

console.log('\nbrief 77 unobtainium refuses honestly');
await buildWithBrief('Bracket material unobtainium 3 mm tinggi 60 lebar 40.');
let got = await read();
check('Mass is not_checked in Properties, naming unobtainium, no number', () => {
  ok(got.mass.mass === 'not_checked', 'mass row: ' + JSON.stringify(got.mass));
  ok(!/^\d/.test(got.mass.value), 'mass prints a number: ' + got.mass.value);
  ok(/unobtainium/i.test(got.mass.src + ' ' + got.material.value),
    'reason does not name it: ' + JSON.stringify(got.mass) + ' / ' + JSON.stringify(got.material));
});
check('Mass refusal also shows in the Checks bar (not only Properties)', () => {
  ok(got.massCheckState === 'not_checked', 'checks mass state: ' + got.massCheckState);
  ok(/not_checked/.test(got.checks) && /unobtainium/i.test(got.checks),
    'checks bar: ' + got.checks.slice(0, 300));
  ok(!/32[.,]4\s*g/.test(got.checks), 'aluminium default mass leaked: ' + got.checks.slice(0, 300));
});
check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
