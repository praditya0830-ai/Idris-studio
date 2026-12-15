/* Bagian 4 (2 Dec 2026): the Studio builds an `ai_code_step`.
 *
 * Rule 5 says the one shape IDRIS Studio has no CAD feature for (here: the nozzle's helical cooling channel) is ONE
 * named AI code step in the same feature tree, written as a small replicad snippet by the solver. Before this the
 * tree was refused whole - "Step 11 uses a feature this build cannot make: 'ai_code_step'" - and the ten valid
 * features were thrown away with it.
 *
 * What this file pins, through the real composer and the real page kernel, with fixtures copied from a solver
 * answer (no solver, no AI is called):
 *   1. ten features + one valid AI code step -> the part builds with 11 nodes, the last one named, and no failure;
 *   2. the same tree with an empty AI code step -> the ten features still build and are shown, the eleventh node is
 *      red with its reason, and the tree carries the badge "Not validated: <shape> missing".
 *
 *   python3 -m http.server 3064 &
 *   BASE_URL=http://127.0.0.1:3064/index.html PW=<playwright/index.mjs> node tests/ai-code-step.spec.mjs
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3064/index.html';
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

/* Ten feature steps, the shape the solver writes for a nozzle wall: a rectangle profile revolved into a tube, its
   flange and eight clearance holes. Sizes are the Uji A ones. */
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

let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(fx) {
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
  /* ?ws skips Home (the page documents it for deep links and tests). Without it storeInit().finally() calls
   * goHome() after DOMContentLoaded and its 60 ms focus timer can take focus away from #inp while the spec
   * presses Enter, so the chat message is never sent and the tree never appears (a second cause of the timeout). */
  const url = BASE + (BASE.includes('?') ? '&' : '?') + 'ws';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idris && document.querySelector('#inp'));
  await page.fill('#inp', 'design a rocket nozzle, inlet 70, throat 30, exit 90 mm, flange 110 x 8, 8 x M6 on PCD 95');
  await page.press('#inp', 'Enter');
  return { page, errors };
}

const rows = (page) => page.locator('#cadLeft ol.pft li').count();
/* the tree is what the page kernel built: every step row exists and none of them carries the red `err` class */
const builtRows = (page) => page.evaluate(() => {
  const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
  return { total: lis.length, failed: lis.filter((li) => /\berr\b/.test(String(li.className || ''))).length };
});

/* L6 (15 Dec 2026): wait for the stable end state, not for the first row count.
 *
 * The page builds a feature tree in front of the engineer (live replay): the eleven `li` rows are in the DOM from
 * the first frame, but rows from `liveLimit + 1` are hidden while the kernel rebuilds prefix by prefix. So
 * "eleven rows exist" is true in ~1.5 s while the real build is still running for ~18 s, and an assertion that
 * reads the tree on that signal reads a half-built tree. On a busy runner the live build can take longer than
 * the old 120 s wait. This helper waits until the tree has finished: 11 rows all visible, no live replay box,
 * no "rebuilding" status, the expected pass/fail state, and the failed-step card when a step failed. */
async function waitTreeSettled(page, { failed = false, timeout = 300000 } = {}) {
  const handle = await page.waitForFunction((expectFailed) => {
    const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
    if (lis.length !== 11) return false;
    if (lis.some((li) => li.hidden)) return false;
    const ck = document.querySelector('#cchecks');
    if (/rebuilding/i.test(String((ck && ck.textContent) || ''))) return false;
    if (document.querySelector('#liveBox')) return false;
    const isErr = (li) => /\berr\b/.test(String(li.className || ''));
    const failedRows = lis.filter(isErr).length;
    if (expectFailed) {
      if (failedRows !== 1 || !lis.slice(0, 10).every((li) => !isErr(li))) return false;
      if (!document.querySelector('#treeFailed')) return false;
    } else {
      if (failedRows !== 0) return false;
      if (document.querySelector('#treeFailed')) return false;
    }
    return true;
  }, failed, { timeout, polling: 100 });
  return handle.jsonValue();
}

/* ---- 1. ten features + a valid AI code step: eleven nodes, nothing failed ------------------------------- */
{
  const { page, errors } = await open(fixture(CODE, 'running', ''));
  await check('the tree opens with eleven nodes (the AI code step is one of them)', async () => {
    await waitTreeSettled(page, { failed: false });
    ok((await rows(page)) === 11, 'expected 11 rows');
  });
  await check('the eleventh node is the named AI code step', async () => {
    const last = await page.locator('#cadLeft ol.pft li').last().innerText();
    ok(/AI code step/i.test(last), 'last node reads: ' + last.replace(/\n/g, ' | '));
    ok(/helical cooling channel/i.test(last), 'the node names the shape: ' + last.replace(/\n/g, ' | '));
  });
  await check('no step failed: there is no failed-step card', async () => {
    ok((await page.locator('#treeFailed').count()) === 0, 'a failed-step card was shown');
  });
  await check('the part is a real solid, and it is not a refused tree', async () => {
    ok((await page.locator('#treeRefused').count()) === 0, 'the tree was refused');
    const r = await builtRows(page);
    ok(r.total === 11 && r.failed === 0, `the tree is not a solid build: ${r.total} rows, ${r.failed} failed`);
  });
  await check('no page error while building', async () => { ok(errors.length === 0, errors.join(' | ')); });
  await page.close();
}

/* ---- 2. an empty AI code step: the ten features are kept, the failed-step card names the reason --------- */
{
  const { page, errors } = await open(fixture('', 'needs_input', 'the model returned nothing'));
  await check('the ten feature steps still build and are shown', async () => {
    await waitTreeSettled(page, { failed: true });
    const r = await builtRows(page);
    ok(r.total === 11 && r.failed === 1, 'the ten features did not build: ' + JSON.stringify(r));
  });
  await check('node eleven is marked failed, with the reason', async () => {
    const last = await page.locator('#cadLeft ol.pft li').last().innerText();
    ok(/AI code step/i.test(last) && /helical cooling channel/i.test(last), 'the eleventh node is not the AI code step: ' + last);
    const t = await page.locator('#treeFailed').innerText();
    ok(/the model returned nothing|wrote no code/i.test(t), 'the failed-step card does not say why: ' + t.replace(/\n/g, ' | '));
  });
  await check('the tree says "Not validated: <shape> missing"', async () => {
    const card = page.locator('#treeFailed');
    await card.waitFor({ timeout: 20000 });
    const t = await card.innerText();
    ok(/Not validated:\s*internal helical cooling channel missing/i.test(t), 'badge text: ' + t.replace(/\n/g, ' | '));
  });
  await check('the rest of the part is shown, not thrown away', async () => {
    const r = await builtRows(page);
    ok(r.total === 11 && r.failed === 1, `the tree was not kept: ${r.total} rows, ${r.failed} failed`);
    ok((await page.locator('#treeRefused').count()) === 0, 'the tree was refused whole');
  });
  await check('no page error', async () => { ok(errors.length === 0, errors.join(' | ')); });
  await page.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const [n, e] of fails) console.log('FAIL ' + n + ': ' + (e && e.message)); process.exit(1); }
