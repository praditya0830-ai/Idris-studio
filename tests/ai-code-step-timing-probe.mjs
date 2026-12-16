/* L6 (15 Dec 2026): where does ai-code-step.spec.mjs spend its time?
 *
 * Same two fixtures and the same page as tests/ai-code-step.spec.mjs. For each run it records the wall-clock
 * time from Enter to every stage the spec waits for (first tree rows, 11 rows, live build gone, ten clean rows,
 * failed card, final eleven rows) and the kernel rebuild durations from window.__idris.actionLog().
 * Report only, exit 0 unless a run exceeds the cap. Run:
 *   BASE_URL=http://127.0.0.1:3064/index.html PW=/tmp/pw3/node_modules/playwright/index.mjs RUNS=20 \
 *     node tests/ai-code-step-timing-probe.mjs
 * Chunks: set RUNS=5 RUN_START=1,6,11,16 and append the JSON lines. The page is opened with ?ws (skip Home)
 * and the probe waits for window.__idris before typing, the same ready state as the spec.
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3064/index.html';
const PW = process.env.PW || '/tmp/pw3/node_modules/playwright/index.mjs';
const RUNS = Number(process.env.RUNS || 20);
const START = Number(process.env.RUN_START || 1);
const TIMEOUT = Number(process.env.CAP_MS || 130000);
const { chromium } = await import(PW);
const FEATURES = [
  { id: 'base', type: 'sketch', p: { prof: 'ents', plane: 'XZ', at: 'value', off: 0, u: 0, v: 0,
    ents: [
      { t: 'line', a: [35, 0], b: [15, 34.64] }, { t: 'line', a: [15, 34.64], b: [45, 124.21] },
      { t: 'line', a: [45, 124.21], b: [43.5, 124.21] }, { t: 'line', a: [43.5, 124.21], b: [13.5, 34.64] },
      { t: 'line', a: [13.5, 34.64], b: [33.5, 0] }, { t: 'line', a: [33.5, 0], b: [35, 0] }] } },
  { id: 'body', type: 'revolve', p: { sketch: 'base', axis: 'Z', angle: 360, op: 'add' } },
  { id: 'flange', type: 'sketch', p: { prof: 'circle', D: 110, plane: 'XY', at: 'value', off: 0, u: 0, v: 0 } },
  { id: 'flange_b', type: 'push', p: { sketch: 'flange', dist: 8, op: 'add' } },
  ...[0, 60, 120, 180, 240, 300].map((a, i) => ({ id: `hole${i + 1}`, type: 'hole', p: {
    D: 6.6, x: +(47.5 * Math.cos(a * Math.PI / 180)).toFixed(3), y: +(47.5 * Math.sin(a * Math.PI / 180)).toFixed(3),
    depthMode: 'thru' } })),
];
const NUMBERS = [
  { k: 'inlet_d_mm', value: 70, unit: 'mm', label: 'given', source: 'you' },
  { k: 'throat_d_mm', value: 30, unit: 'mm', label: 'given', source: 'you' },
  { k: 'exit_d_mm', value: 90, unit: 'mm', label: 'given', source: 'you' },
  { k: 'bell_length_mm', value: 89.569, unit: 'mm', label: 'computed', source: 'Rao 80 % bell' },
];
const CODE = "const c = drawCircle(4).sketchOnPlane('XY').extrude(400).translate([20, 0, -120]);\nreturn { body: body.cut(c) };";
const fixture = (code, state, reason) => ({
  success: true, intent: 'discuss', answer: 'Fixture: the nozzle recipe with its one AI code step.',
  cad: { title: 'Rocket nozzle (bell)', material: 'inconel', read_by: 'IDRIS feature recipe (validated)',
    feature_tree: [...FEATURES, { id: 'f11', type: 'ai_code_step', shape: 'internal helical cooling channel',
      state, reason, code }],
    numbers: NUMBERS, missing: [] },
  rung: 'features', fidelity: 'features', numbers: NUMBERS, not_checked: ['strength (FEA)'],
});
async function open(browser, fx, label, run) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.addInitScript((body) => {
    const of = window.fetch;
    window.fetch = async (u, o) => {
      const url = typeof u === 'string' ? u : (u && u.url) || '';
      if (/\/chat$/.test(url) && o && String(o.method || 'GET').toUpperCase() === 'POST') {
        return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return of(u, o);
    };
  }, fx);
  const t0 = Date.now();
  await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'ws', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idris && document.querySelector('#inp'));
  const tGoto = Date.now() - t0;
  await page.fill('#inp', 'design a rocket nozzle, inlet 70, throat 30, exit 90 mm, flange 110 x 8, 8 x M6 on PCD 95');
  await page.press('#inp', 'Enter');
  const tEnter = Date.now() - t0;
  const marks = {};
  const mark = (k, t) => { if (marks[k] == null) marks[k] = t; };
  let last = null, timedOut = false, polls = 0;
  while (true) {
    const s = await page.evaluate(() => {
      const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
      const vis = lis.filter((li) => !li.hidden);
      const lb = document.querySelector('#liveBox');
      return {
        rows: lis.length, visible: vis.length,
        failed: lis.filter((li) => /\berr\b/.test(String(li.className || ''))).length,
        clean10: lis.length === 11 && lis.slice(0, 10).every((li) => !/\berr\b/.test(String(li.className || ''))),
        live: lb ? String((lb.querySelector('.lb-step') || {}).textContent || '').replace(/\s+/g, ' ').trim() : null,
        failedCard: !!document.querySelector('#treeFailed'),
        refused: !!document.querySelector('#treeRefused'),
        doneMark: String((document.querySelector('#doneMark') || {}).textContent || ''),
        busy: /rebuilding/.test(String((document.querySelector('#cchecks') || {}).textContent || '')),
        liveState: !!(window.__idris && window.__idris.state.part && window.__idris.state.part.tree && window.__idris.state.part.tree.live),
      };
    }).catch((e) => ({ evalError: String(e.message || e) }));
    polls++;
    const t = Date.now() - t0;
    last = s;
    if (s.rows > 0) mark('firstRow', t);
    if (s.rows === 11) mark('rows11', t);
    if (s.visible === 11) mark('visible11', t);
    if (s.live) mark('liveBox', t);
    if (s.rows > 0 && !s.live && !s.busy) mark('liveGone', t);
    if (s.clean10) mark('clean10', t);
    if (s.failedCard) mark('failedCard', t);
    if (s.visible === 10 && s.failed === 1) mark('visible10failed', t);
    const settled = label === 'valid'
      ? (s.rows === 11 && s.visible === 11 && !s.live && !s.busy)
      : (s.rows === 11 && s.visible === 11 && s.failed === 1 && s.failedCard && !s.live && !s.busy && s.clean10);
    if (settled) { mark('settled', t); break; }
    if (t >= TIMEOUT) { timedOut = true; mark('timeout', t); break; }
    await new Promise((r) => setTimeout(r, 100));
  }
  const log = await page.evaluate(() => (window.__idris && window.__idris.actionLog ? window.__idris.actionLog() : []))
    .catch(() => []);
  const rebuilds = log.filter((e) => e.action === 'rebuild').map((e) => ({ result: e.result, detail: e.detail }));
  console.log(JSON.stringify({ run, label, tGoto, tEnter, marks, timedOut, polls, last, errors, rebuilds }));
  await page.close();
  return { timedOut, marks };
}
const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let timeouts = 0;
for (let r = START; r < START + RUNS; r++) {
  for (const [label, fx] of [['valid', fixture(CODE, 'running', '')],
                             ['empty', fixture('', 'needs_input', 'the model returned nothing')]]) {
    const got = await open(browser, fx, label, r);
    if (got.timedOut) timeouts++;
  }
}
await browser.close();
console.error(`runs=${START}-${START + RUNS - 1} timeouts=${timeouts}`);
