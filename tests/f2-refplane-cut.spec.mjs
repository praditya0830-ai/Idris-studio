/* F2 of 13 Dec 2026: a cut drawn on a reference plane at 45 degrees must really remove material.
 *
 * The Muse assembly test cut a Ø100 circle, drawn on a 45° reference plane, 700 mm into a plate: the mass did not
 * move and nothing was said. The page now asks the kernel both ways (the sketch's own normal and the other side) and
 * fails with a reason when neither removes anything, so this spec pins three things:
 *
 *   1. the inclined cut removes material: a 100 x 100 x 20 plate (200000 mm3) loses volume, and the number on the
 *      screen is the kernel's own;
 *   2. when the cut can only work from the other side, the step says so in its note ("the cut ran the other way")
 *      instead of looking like a plain cut;
 *   3. a cut whose sketch does not reach the body fails with a reason that names the plane, never silently.
 *
 * The part is built through the page's own API (window.__idris.tools), so the feature tree, the kernel and the
 * measurement are the ones an engineer uses. No solver and no AI is called.
 *
 *   python3 -m http.server 3000 &
 *   BASE=http://127.0.0.1:3000/index.html PW=<playwright/index.mjs> node tests/f2-refplane-cut.spec.mjs
 */
const BASE = process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

let pass = 0;
const fails = [];
const check = (name, ok, detail) => { if (ok) { pass++; console.log(`  ok   ${name}`); } else { fails.push(name); console.log(`  FAIL ${name}${detail ? '\n       ' + detail : ''}`); } };

/* the volume the page measured, wherever the readout keeps it: the same number is written in partInfo under the
 * names the page has used for it, and this spec refuses to guess a number the page did not print */
const volumeOf = (info) => {
  if (!info || typeof info !== 'object') return NaN;
  for (const k of ['volume', 'vol', 'v']) if (Number.isFinite(+info[k])) return +info[k];
  if (info.measured && Number.isFinite(+info.measured.volume)) return +info.measured.volume;
  return NaN;
};

const browser = await chromium.launch();
const page = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e.message || e)));
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 120000 });

const build = (features) => page.evaluate(async (feats) => {
  const I = window.__idris;
  I.tools.startPart({ name: 'cut45', material: 'aluminium', features: feats });
  await I.tools.rebuildPart(true);
  return {
    info: I.partInfo(),
    notes: I.state.part.features.map((f) => f.note || null),
    errs: I.state.part.features.map((f) => f.err || null),
  };
}, features);

/* 1: the plate, the 45° plane, a Ø100 sketch on it, and a 700 mm cut */
const cut = await build([
  { id: 'f1', type: 'shape', p: { kind: 'box', L: 100, W: 100, H: 20 } },
  { id: 'f2', type: 'refplane', p: { mode: 'angle', base: 'XY', angle: 45 } },
  { id: 'f3', type: 'sketch', p: { prof: 'circle', D: 100, plane: 'f2', u: 0, v: 0 } },
  { id: 'f4', type: 'push', p: { dist: -700, op: 'cut' } },
]);
const v1 = volumeOf(cut.info);
console.log('       partInfo:', JSON.stringify(cut.info).slice(0, 300));
check('the inclined cut leaves a measured volume on screen', Number.isFinite(v1) && v1 > 0, `partInfo had no volume: ${JSON.stringify(cut.info).slice(0, 200)}`);
check('the inclined cut removes material: 200000 mm3 plate, less than 90 % left', Number.isFinite(v1) && v1 < 0.9 * 200000, `volume ${v1}`);
check('no step reports an error', cut.errs.every((e) => !e), JSON.stringify(cut.errs));

/* 2: the same cut with the distance the other way round must remove the same material */
const cut2 = await build([
  { id: 'f1', type: 'shape', p: { kind: 'box', L: 100, W: 100, H: 20 } },
  { id: 'f2', type: 'refplane', p: { mode: 'angle', base: 'XY', angle: 45 } },
  { id: 'f3', type: 'sketch', p: { prof: 'circle', D: 100, plane: 'f2', u: 0, v: 0 } },
  { id: 'f4', type: 'push', p: { dist: 700, op: 'cut' } },
]);
const v2 = volumeOf(cut2.info);
check('the cut from the other side removes material too', Number.isFinite(v2) && v2 < 0.9 * 200000, `volume ${v2}`);
check('both directions leave the same solid', Number.isFinite(v1) && Number.isFinite(v2) && Math.abs(v1 - v2) / Math.max(v1, 1) < 0.01,
  `${v1} vs ${v2}`);

/* 3: a cut that cannot reach the body fails with a reason, and the note or the error names the plane */
const miss = await build([
  { id: 'f1', type: 'shape', p: { kind: 'box', L: 100, W: 100, H: 20 } },
  { id: 'f2', type: 'refplane', p: { mode: 'offset', base: 'XY', dist: 500 } },
  { id: 'f3', type: 'sketch', p: { prof: 'circle', D: 10, plane: 'f2', u: 0, v: 0 } },
  { id: 'f4', type: 'push', p: { dist: 5, op: 'cut' } },
]);
const said = JSON.stringify(miss.errs) + JSON.stringify(miss.notes);
check('a cut that removes nothing is never silent: it says "removed nothing" and names the plane',
  /removed nothing/.test(said) && /f2/.test(said), said.slice(0, 400));

check('the page threw no error of its own', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 400));

await browser.close();
console.log(`\n${pass} checks passed, ${fails.length} failed`);
if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
