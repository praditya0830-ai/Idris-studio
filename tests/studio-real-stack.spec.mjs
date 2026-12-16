/* Part 4 of 10 Dec 2026: the Studio, the real solver and the real CAD worker, together, in one test.
 *
 * This is the test that would have caught 10 Dec's "Empty design": the Studio's browser specs ran against a mock
 * server, and the solver's tests never opened the Studio, so a recipe that passed on the server and failed in the
 * browser was invisible to both.
 *
 * What it does, with no Claude key and no cost:
 *   * types the exact K1, K6 and K4 briefs from `tests/fixtures/briefs/dec10-*.txt` into the Studio;
 *   * the solver reads and writes them from the recordings (`IDRIS_REPLAY_BRIEFS`, see Idris-ai `replay_briefs.py`);
 *   * the real CAD worker builds and measures them on the real kernel;
 *   * K1: the model is drawn in the viewport (not "Empty design"), the Contract panel has its rows, the job's one
 *     status is `done`, and the size on screen is the size the worker measured;
 *   * K6: the 11 Dec 2026 live recording is `done` since the solver's P1 fix of 12 Dec 2026 (the contract's process
 *     word "CNC" now reaches the recipe). The part is drawn and the size on screen is the worker's;
 *     (a job that is not finished is still checked, against the golden payload, in `c4-open-not-finished.spec.mjs`)
 *   * K4: the conflict is shown in the panel, and no model is claimed.
 *
 *   SOLVER=http://127.0.0.1:8010 BASE=http://127.0.0.1:3000/index.html \
 *     PW=/tmp/pw2/node_modules/playwright/index.mjs node tests/studio-real-stack.spec.mjs k1
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3000/index.html';
const SOLVER = (process.env.SOLVER || 'http://127.0.0.1:8010').replace(/\/+$/, '');
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const only = process.argv.slice(2);
const WANT = only.length ? only : ['k1', 'k6', 'k4'];

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
const responses = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const text = m.text().slice(0, 200);
  const loc = (typeof m.location === 'function' ? m.location() : null) || {};
  // L5 (15 Dec 2026): the Studio asks GET /v1/account/config and fails closed. A solver without the accounts
  // routes yet answers 404; that is the expected disabled state, not a page error.
  if (/\/v1\/account\/config(?:\?|$)/.test(String(loc.url || '')) && /\b404\b/.test(text)) return;
  errors.push('console: ' + text);
});
page.on('response', async (r) => {
  if (!/\/design\/job\/[^/]+(\?|$)/.test(r.url())) return;
  try { responses.push({ url: r.url(), body: await r.json() }); } catch (e) { /* a poll that was cut off */ }
});

await page.goto(BASE + '?api=' + encodeURIComponent(SOLVER), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) { h.hidden = true; } document.body.classList.remove('at-home'); });
await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });

const closeJob = async () => {
  const b = page.locator('#jobPanel button', { hasText: /^(Close|Tutup)$/ }).first();
  if (await b.count()) { await b.click().catch(() => {}); }
};

for (const name of WANT) {
  const brief = readFileSync(new URL(`./fixtures/briefs/dec10-${name}.txt`, import.meta.url), 'utf8').trim();
  console.log(`\n=== ${name}: ${brief.slice(0, 90)}`);
  if (name !== 'k1') {
    /* A fresh page per not-done brief: otherwise the previous part is still in the viewport, and a job that drew
     * nothing would be checked against the old model. */
    await page.goto(BASE + '?api=' + encodeURIComponent(SOLVER), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
    await page.evaluate(() => { const h = document.querySelector('#home'); if (h) { h.hidden = true; } document.body.classList.remove('at-home'); });
  }
  await page.evaluate(() => { const c = document.querySelector('#chat'); if (c) c.innerHTML = ''; });
  responses.length = 0;
  await page.evaluate((t) => window.__idris.chat(t), brief);
  await page.waitForSelector('#jobPanel', { timeout: 120000 }).catch(() => {});
  const panel = await page.locator('#jobPanel').count();
  check(`${name}: the job panel opened`, () => ok(panel === 1, 'no #jobPanel'));

  // Wait for a poll whose status is final. The panel's own text is checked after that, not used as the clock: it can
  // stop saying "designing" for a moment before the first poll lands.
  const FINAL = ['done', 'not_finished', 'ai_timeout', 'needs_input', 'conflict', 'failed', 'stopped'];
  const until = Date.now() + 8 * 60 * 1000;
  let job = null;
  while (Date.now() < until) {
    job = [...responses].reverse().map((r) => r.body).find((b) => b && FINAL.includes(b.status));
    if (job) break;
    await page.waitForTimeout(1000);
  }
  check(`${name}: the solver answered with a job`, () => ok(!!job, 'no finished job response was seen'));
  if (!job) continue;

  const panelText = await page.locator('#jobPanel').innerText().catch(() => '');
  const contractRows = await page.locator('#jobContract tbody tr').count();
  const emptyShown = await page.evaluate(() => { const v = document.querySelector('#vempty'); return !!v && !v.classList.contains('hide') && v.offsetParent !== null; });

  // The poll body carries the one status inside `result`; older answers put it at the top. Read both, the same way
  // the page does (`pollJob`).
  const one = job.one_status || (job.result && job.result.one_status) || null;
  const built = job.built != null ? job.built : (job.result && job.result.built) || 0;

  if (name === 'k4') {
    check('k4: the conflict is shown, with the two numbers', () => {
      ok(/conflict|konflik|cannot both hold|tidak bisa benar bersamaan/i.test(panelText), 'the panel does not say conflict:\n' + panelText.slice(0, 500));
      ok(one && one.state !== 'done', 'a conflict was reported as done');
    });
    check('k4: no model is claimed for a conflict', () => ok(emptyShown || built === 0, 'a model was claimed'));
    writeFileSync(DOCS + 'dec10-k4-conflict-1366.png', await page.screenshot({ animations: 'disabled' }));
    await closeJob();
    continue;
  }

  if (name === 'k1' || name === 'k6') {
    // S3 of 12 Dec 2026: the flange recording is `done` now. Its build was always right; only the solver's process
    // row was wrong, so a Studio that drew it as not finished would be holding the old bug.
    check(`${name}: the job's one status is done`, () => {
      ok(one && one.state === 'done', `one_status: ${JSON.stringify(one && one.state)}`);
      ok(job.status === 'done', 'status: ' + job.status);
      ok(built >= 1, 'built: ' + built);
    });
    check(`${name}: the viewport is not empty`, () => {
      ok(!emptyShown, 'the viewport still shows "Empty design"');
      ok(/Design job finished|Job desain selesai/i.test(panelText), 'the panel does not say the job finished');
    });
  } else {
    /* A brief this spec still expects to stay open. All three recorded briefs here are done or a conflict since
     * 12 Dec 2026, so this branch is kept for a `WANT` that says otherwise; the not-finished drawing itself is
     * checked in `c4-open-not-finished.spec.mjs`, on the golden payload. */
    check(`${name}: the job ended not_finished, with the part built`, () => {
      ok(one && one.state === 'not_finished', `one_status: ${JSON.stringify(one && one.state)}`);
      ok(job.status === 'not_finished', 'status: ' + job.status);
      ok(built >= 1, 'built: ' + built);
    });
    check(`${name}: the panel says the job is not finished`, () => {
      ok(/not finished|belum selesai/i.test(panelText), 'the panel does not say the job is not finished:\n' + panelText.slice(0, 500));
      ok(!/Design job finished|Job desain selesai/i.test(panelText), 'a not-finished job is drawn as finished');
    });
    /* The built variant is offered, not drawn: the job did not pass, so the page may not put a model on screen by
     * itself and look finished. This is checked on a fresh page, so the K1 part cannot stand in for it. */
    check(`${name}: nothing is drawn until the built variant is opened`, () =>
      ok(emptyShown, 'a not-finished job put a model in the viewport by itself'));
  }
  check(`${name}: the Contract panel is filled`, () => ok(contractRows > 0, 'no contract rows'));
  const drawn = await page.evaluate(() => {
    const info = window.__idris.partInfo ? window.__idris.partInfo() : null;
    const v = window.__idris.viewer || null;
    return { size: info && info.size ? info.size : null, vol: info ? info.vol : null,
      viewer: v && v.model ? v.model.size : null, parts: v && v.parts ? v.parts.length : 0 };
  });
  if (name === 'k1' || name === 'k6') check(`${name}: a solid is drawn, and it is the worker's size`, () => {
    /* S3 of 11 Dec 2026: a not_finished job may send the measured bounds on `measured` and not on the variant, so
     * the worker's box is read from either place; the size on screen is still the worker's, not the recipe's. */
    const v0 = ((job.result && job.result.variants) || job.variants || [])[0] || {};
    const server = v0.bbox || (job.measured && job.measured.bounds)
      || ((job.result && job.result.measured) || {}).bounds;
    ok(server && Array.isArray(server[0]), 'the job carries no worker bbox');
    ok(drawn.size || drawn.viewer, 'the viewer has no size');
    /* the worker's bbox is x/y/z; the viewer draws a z-up solid, so compare the three extents as a set */
    const want = [0, 1, 2].map((k) => +(server[1][k] - server[0][k]).toFixed(2)).sort((a, b) => a - b);
    const got = (drawn.size || drawn.viewer).map((v) => +(+v).toFixed(2)).sort((a, b) => a - b);
    const close = want.every((w, k) => Math.abs(w - got[k]) <= 1.0);
    ok(close, `on screen ${JSON.stringify(got)} vs the worker ${JSON.stringify(want)}`);
  });
  writeFileSync(DOCS + `dec10-${name}-viewport-1366.png`, await page.screenshot({ animations: 'disabled' }));
  await closeJob();
}

check('no page error', () => ok(errors.length === 0, errors.slice(0, 4).join('; ')));
console.log(`\n${pass}/${pass + fails.length} checks passed`);
await browser.close();
if (fails.length) { for (const [n, e] of fails) console.log('FAILED ' + n + ': ' + (e && e.message)); process.exit(1); }
