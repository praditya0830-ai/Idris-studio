/* v0.45 (brief 25 Nov, B1/B2/B3): a feature part arrives as an editable tree, is built one real kernel step at a
 * time, can be skipped to the same solid, and says where its numbers came from. No AI: the /chat answer is a fixture
 * built from the same {id, type, p} steps the solver sends.
 *
 * Run: python3 -m http.server 3051 (in this folder, background) then
 *      NODE_PATH=/tmp/pw/node_modules node tests/b3-feature-rung.spec.mjs [viewport-width]
 *
 * Read timing (14 Dec 2026): the tree and the step caption are drawn from the same render, and while the kernel
 * builds one step the page holds only the steps built so far. A single read can land inside that window, so this
 * spec records every caption the page draws (MutationObserver), then checks the state that stands still: the whole
 * six-step tree after a finished rebuild, and a caption history whose first total is the recipe's six steps.
 *
 * F3 (16 Dec 2026): the spec opens the documented `?ws` deep link and waits for the app to be ready before typing.
 * Without it, storeInit().finally() calls goHome() and focuses #homeAsk 60 ms later; if that lands while the spec
 * presses Enter in #inp, the message is never sent and the badge wait times out (the same race L6 fixed in
 * ai-code-step). The fixed sleeps for the live caption are replaced by waits on the state that must become true.
 */
import { chromium } from 'playwright';

const W = Number(process.argv[2] || 1366), H = W === 1280 ? 800 : 768;
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3051/index.html';

const CAD = {
  title: 'Mounting plate', material: 'steel', read_by: 'IDRIS feature recipe (validated)',
  feature_template: 'plate', feature_origin: 'template', shape_class: 'prismatic',
  feature_tree: [
    { id: 'base', type: 'sketch', p: { prof: 'rect', W: 120, Hh: 80, plane: 'XY', at: 'value', off: 0, u: 0, v: 0 } },
    { id: 'body', type: 'push', p: { sketch: 'base', dist: 8, op: 'add' } },
    { id: 'hole1', type: 'hole', p: { D: 9, x: 42, y: 22, depthMode: 'thru' } },
    { id: 'hole2', type: 'hole', p: { D: 9, x: 42, y: -22, depthMode: 'thru' } },
    { id: 'hole3', type: 'hole', p: { D: 9, x: -42, y: -22, depthMode: 'thru' } },
    { id: 'hole4', type: 'hole', p: { D: 9, x: -42, y: 22, depthMode: 'thru' } }
  ],
  numbers: [
    { k: 'length_mm', value: 120, unit: 'mm', source: 'you' },
    { k: 'width_mm', value: 80, unit: 'mm', source: 'you' },
    { k: 'thickness_mm', value: 8, unit: 'mm', source: 'you' },
    { k: 'hole_d_mm', value: 9, unit: 'mm', source: 'table:ISO 273 medium', assumed: true }
  ],
  missing: []
};

let ok = true;
const check = (name, cond, extra) => {
  if (!cond) ok = false;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || extra == null ? '' : ' -> ' + extra));
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
await page.addInitScript((cad) => {
  const of = window.fetch;
  window.fetch = async (u, o) => {
    const url = typeof u === 'string' ? u : (u && u.url) || '';
    if (/\/chat$/.test(url) && o && String(o.method || 'GET').toUpperCase() === 'POST') {
      return new Response(JSON.stringify({
        success: true, intent: 'discuss', answer: 'Fixture: a plate from the feature recipe.', cad,
        rung: 'features', fidelity: 'features', numbers: cad.numbers, not_checked: ['strength (FEA)']
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return of(u, o);
  };
}, CAD);
/* every caption the page draws during the live build, with the tree that belongs to that same render */
await page.addInitScript(() => {
  window.__b3 = { caps: [] };
  const snap = () => {
    const e = document.querySelector('#liveBox .lb-step'), ol = document.querySelector('#cadLeft ol.pft');
    if (!e || !ol) return;
    const lis = [...ol.children];
    const rec = { t: String(e.textContent || '').replace(/\s+/g, ' ').trim(),
      rows: lis.filter((li) => !li.hidden).length, all: lis.length,
      src: String((document.querySelector('#liveBox .lb-src') || {}).textContent || '').replace(/\s+/g, ' ').trim() };
    const last = window.__b3.caps[window.__b3.caps.length - 1];
    if (last && last.t === rec.t) window.__b3.caps[window.__b3.caps.length - 1] = rec;   // repainted: keep the newest tree
    else window.__b3.caps.push(rec);
  };
  /* observe(document), not documentElement: at init-script time the document can still have no root element */
  new MutationObserver(snap).observe(document,
    { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
});

const caps = () => page.evaluate(() => (window.__b3 && window.__b3.caps) || []);
const rows = () => page.evaluate(() => document.querySelectorAll('#cadLeft ol.pft li:not([hidden])').length);
const volume = async () => {
  const t = await page.locator('#cadProps').innerText();
  const m = t.match(/([\d.,]+)\s*cm³/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

try {
  /* ?ws skips Home, so its delayed #homeAsk focus cannot take the Enter key away from #inp. */
  const url = BASE + (BASE.includes('?') ? '&' : '?') + 'ws';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idris && document.querySelector('#inp')
    && !document.body.classList.contains('at-home'), null, { timeout: 30000, polling: 100 });
  await page.fill('#inp', 'design a mounting bracket plate 120x80x8 with 4 holes M8');
  await page.press('#inp', 'Enter');

  /* Wait for the feature tree to stand still: badge, six rows and one finished rebuild. */
  await page.waitForFunction(() => {
    const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
    return !!document.querySelector('#treeBadge [data-tree-badge="features"]') && lis.length === 6
      && /Rebuild selesai/.test((document.querySelector('#doneMark') || {}).textContent || '');
  }, null, { timeout: 90000, polling: 100 });
  check('badge: built with CAD features (editable)', /Built with CAD features/.test(await page.locator('#treeBadge').innerText()));
  const tree = await page.evaluate(() => ({
    done: String((document.querySelector('#doneMark') || {}).textContent || ''),
    lis: [...document.querySelectorAll('#cadLeft ol.pft li')].map((li) => (li.hidden ? 'hidden: ' : 'shown: ')
      + String(li.innerText || '').replace(/\s+/g, ' ').trim()) }));
  /* rows 2..6 are still hidden while the live build runs: only the row's own words are checked here, not its state */
  const rowName = (t) => String(t).replace(/^(shown|hidden): /, '');
  const names = tree.lis.map(rowName);
  check('feature tree: 6 rows in the solver order', names.length === 6 && /^1\. Sketch/.test(names[0])
    && /^2\. Push/.test(names[1]) && names.slice(2).every((t, i) => new RegExp(`^${i + 3}\\. Hole`).test(t)),
    JSON.stringify(tree));

  // live build: wait for the recorded captions to reach step 3 (or for the replay to end), never a fixed sleep
  await page.waitForFunction(() => {
    const got = ((window.__b3 && window.__b3.caps) || []).filter((s) => /^Step \d+\/\d+/.test(s.t));
    if (!got.length) return false;
    if (Number(got[got.length - 1].t.match(/^Step (\d+)\//)[1]) >= 3) return true;
    const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
    return !document.querySelector('#liveBox') && lis.length === 6 && lis.every((li) => !li.hidden);
  }, null, { timeout: 90000, polling: 100 });
  const seen = (await caps()).filter((s) => /^Step \d+\/\d+/.test(s.t));
  /* the caption names the recipe's total (6), even while the kernel holds only the built steps */
  const badTotal = seen.filter((s) => !/^Step \d+\/6\b/.test(s.t));
  check('live build: every caption counts the recipe\'s 6 steps', seen.length > 0 && !badTotal.length,
    badTotal.length ? `${badTotal.length} of ${seen.length} named the wrong total: ${badTotal[0].t} (rows=${badTotal[0].rows}/${badTotal[0].all})`
      : `${seen.length} captions, all /6`);
  const mismatch = seen.filter((s) => Number(s.t.match(/^Step (\d+)\//)[1]) !== s.rows);
  check('live build: tree shows exactly the steps built so far', !mismatch.length,
    mismatch.slice(0, 3).map((s) => `rows=${s.rows} caption=${s.t}`).join(' | '));
  const steps = [...new Set(seen.map((s) => Number(s.t.match(/^Step (\d+)\//)[1])))];
  check('live build: the part is built step by step (not one frame)', steps.length >= 3, JSON.stringify(steps));
  check('live build: the caption names the step and its source', seen.some((s) => /you gave it|ISO 273/.test(s.src)),
    seen.slice(0, 4).map((s) => s.src).join(' | '));
  check('live build: the caption starts at step 1 of 6', seen[0] && seen[0].t.startsWith('Step 1/6'), seen[0] && seen[0].t);

  // Skip lands on the same solid: all six steps built by the kernel, nothing left hidden
  // the live box is redrawn on every step, so click the button as soon as it exists (or the replay already ended)
  await page.waitForFunction(() => {
    if (document.querySelector('[data-live-skip]')) return true;
    const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
    return !document.querySelector('#liveBox') && lis.length === 6 && lis.every((li) => !li.hidden);
  }, null, { timeout: 30000, polling: 50 });
  await page.evaluate(() => { const b = document.querySelector('[data-live-skip]'); if (b) b.click(); });
  /* Wait for the stable end state: live box gone, all six rows shown, and no rebuild still running. */
  await page.waitForFunction(() => {
    const lis = [...document.querySelectorAll('#cadLeft ol.pft li')];
    return !document.querySelector('#liveBox') && lis.length === 6 && lis.every((li) => !li.hidden)
      && !/^working/.test(String((document.querySelector('#doneMark') || {}).textContent || ''));
  }, null, { timeout: 60000, polling: 100 });
  check('skip: every tree row is shown again', (await rows()) === 6);

  await page.click('#cadTabs button[data-ctab="check"]');
  await page.waitForFunction(() => /cm³/.test(document.querySelector('#cadProps').innerText), null, { timeout: 30000 });
  const v8 = await volume();
  check('skip: volume = 120x80x8 - 4x ISO 273 M8 (74.76 cm³)', Math.abs(v8 - 74.76) < 0.05, String(v8));

  // B3: edit the thickness in the tree and rebuild from that step
  await page.evaluate(() => document.querySelector('#cadLeft ol.pft li:nth-child(2) .pfn').click());
  await page.waitForSelector('#cadProps input[data-k="dist"]', { timeout: 15000 });
  await page.fill('#cadProps input[data-k="dist"]', '10');
  await page.evaluate(() => {
    const b = document.querySelector('#cadProps .pact .chip.primary');
    b.disabled = false;
    b.click();
  });
  // wait for the rebuild, then leave the step form (Escape) so the Check panel shows the measured volume again
  await page.waitForFunction(() => /solid \u00b7 6 features/.test(document.querySelector('#cchecks').innerText), null, { timeout: 60000 });
  await page.press('#cadProps input[data-k="dist"]', 'Escape');
  await page.evaluate(() => document.querySelector('#cadTabs button[data-ctab="check"]').click());
  await page.waitForFunction(() => {
    const t = document.querySelector('#cadProps').innerText;
    const m = t.match(/([\d.,]+)\s*cm³/);
    return m && Math.abs(Number(m[1].replace(/,/g, '')) - 93.46) < 0.1;
  }, null, { timeout: 60000 });
  const v10 = await volume();
  check('edit: thickness 8 -> 10 changes the volume to 93.46 cm³', Math.abs(v10 - 93.46) < 0.1, String(v10));
  check('edit: the badge still says features', (await page.locator('#treeBadge [data-tree-badge="features"]').count()) === 1);
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  check('run finished without an exception', false, String(e.message || e).slice(0, 300));
} finally {
  await browser.close();
}
console.log(ok ? 'ALL PASS' : 'FAILURES');
/* exitCode, not exit(): process.exit drops stdout that is still buffered, and a run started by run-specs writes to a pipe */
process.exitCode = ok ? 0 : 1;
