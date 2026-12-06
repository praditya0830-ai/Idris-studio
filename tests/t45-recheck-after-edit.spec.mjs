/* T45 (Bagian 4, 6 Dec 2026): an edit in the feature tree is checked on the server, and the Contract panel marks
 * the item the edit broke.
 *
 * The browser does not judge here: the edited tree is POSTed to /design/job/<id>/recheck, the solver's worker builds
 * and measures it and the locked contract decides. This spec runs a real Chromium against the real page, mocks the
 * solver, and reads the panel the engineer sees:
 *
 *   a  the POST carries the edited tree (the edited hole diameter is in the body);
 *   b  the row the server called red is marked, and the untouched row is green;
 *   c  the header says "Not all checks pass", and the note names the broken item;
 *   d  an all-pass answer turns the panel green;
 *   e  a refusal shows its reason and marks nothing as a pass.
 *
 *   BASE=http://127.0.0.1:3000/index.html PW=<playwright/index.mjs> node tests/t45-recheck-after-edit.spec.mjs
 */
const BASE = process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW || 'playwright';
const { chromium } = await import(PW);

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const CONTRACT = {
  state: 'locked', hash: 'abc123',
  items: [
    { id: 'd1', kind: 'dimension', quote: 'pelat baja 3 mm', value: 3, unit: 'mm', value_mm: 3, label: 'given' },
    { id: 'f1', kind: 'feature', quote: 'dua lubang M8', value: 'M8', unit: null, value_mm: 9, label: 'assumed', bolt: 'M8' },
  ],
};
const JOB = { id: 'job-t45', status: 'done', request: 'bikin braket L dari pelat baja 3 mm', answer: '',
  events: [], activity: [], variants: [], roundsData: [], stages: [],
  result: { contract: JSON.parse(JSON.stringify(CONTRACT)), answer: '', checks: [], variants: [] } };
const PART = { name: 'braket L', material: 'steel', fromJob: true,
  features: [{ id: 's1', type: 'sketch', p: { shape: 'rect', w: 40, h: 60 } },
             { id: 's2', type: 'push', p: { dist: 3 } },
             { id: 'h1', type: 'hole', p: { d: 5, at: [20, 40], thru: true } }] };   // the edit: Ø9 -> Ø5

const rows = (contract, states) => (contract.items || []).map((it) => ({
  id: it.id, kind: it.kind, quote: it.quote, state: states[it.id] || 'not_checked',
  observed: states[it.id] === 'pass' ? { value: it.value_mm } : null,
  reason: states[it.id] === 'fail' ? 'the brief states 2 hole(s) of Ø9; the kernel found 0' : null,
}));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const posts = [];
  let mode = 'broken';
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = req.url();
    const json = (o, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/design\/job\/[^/]+\/recheck$/.test(url)) {
      const body = JSON.parse(req.postData() || '{}');
      posts.push(body);
      if (mode === 'refused') {
        return json({ success: false, error: 'this job has no locked contract, so an edit cannot be judged' }, 409);
      }
      const allPass = mode === 'pass';
      const contract = JSON.parse(JSON.stringify(CONTRACT));
      contract.check = { items: rows(contract, { d1: 'pass', f1: allPass ? 'pass' : 'fail' }),
        done: allPass, verdict: allPass ? 'pass' : 'fail', broken: allPass ? [] : ['f1'] };
      return json({ success: allPass, ok: allPass, job_id: 'job-t45', contract,
        check: { items: contract.check.items, done: allPass, verdict: contract.check.verdict,
          broken: contract.check.broken } });
    }
    // the page and its own code are real; only the solver is mocked
    if (req.resourceType() === 'document' || /\.(js|mjs|css|woff2?|png|svg|json|wasm)$/.test(url)) return route.continue();
    return json({ success: true, intent: 'discuss', answer: '' });
  });

  await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.IDRIS && typeof window.IDRIS.setJob === 'function', null, { timeout: 60000 });

  // a: a real edit goes to the server, with the edited number in the body
  await page.evaluate((job) => window.IDRIS.setJob(job), JOB);
  await page.evaluate((part) => window.IDRIS.jobRecheck(window.IDRIS.getJob(), part), PART);
  check('a. the edited tree is POSTed to /recheck', () => {
    ok(posts.length === 1, `expected one POST, got ${posts.length}`);
    const steps = posts[0].steps || [];
    const hole = steps.find((s) => s.type === 'hole');
    ok(hole && hole.p && +hole.p.d === 5, 'the edited hole diameter 5 is not in the request: ' + JSON.stringify(steps));
    ok(steps.length === 3, 'the whole tree is sent, not one step');
  });

  const dom = await page.evaluate(() => {
    const row = document.querySelector('#jobContract tr[data-item="f1"]');
    const good = document.querySelector('#jobContract tr[data-item="d1"]');
    const note = document.querySelector('#jobRecheck');
    return { state: row && row.getAttribute('data-state'), broke: row && row.getAttribute('data-broke-now'),
      cls: (row && row.className) || '', good: good && good.getAttribute('data-state'),
      note: (note && note.textContent) || '', noteState: note && note.getAttribute('data-state'),
      head: (document.querySelector('#jobContract .ck-not-all') || {}).textContent || '',
      all: !!document.querySelector('#jobContract .ck-pass-all'),
      hash: ((window.IDRIS.getJob().result || {}).contract || {}).hash };
  });

  check('b. the row the server called red is marked, the untouched row is green', () => {
    ok(dom.state === 'fail', 'f1 state: ' + dom.state);
    ok(dom.broke === '1' && /ck-broken/.test(dom.cls), 'f1 is not marked as broken: ' + dom.cls);
    ok(dom.good === 'pass', 'the untouched item d1 is not green: ' + dom.good);
  });
  check('c. the panel says not all checks pass, and the note names the item', () => {
    ok(/not all checks pass/i.test(dom.head), 'header: ' + dom.head);
    ok(!dom.all, 'the panel claimed every check passed after a red recheck');
    ok(dom.noteState === 'broken' && /f1/.test(dom.note), 'the note does not name the broken item: ' + dom.note);
  });
  check('the recheck did not edit the contract in the browser', () => {
    ok(dom.hash === 'abc123', 'the contract hash changed in the browser: ' + dom.hash);
  });

  // d: an all-pass answer turns the panel green
  mode = 'pass';
  await page.evaluate((part) => window.IDRIS.jobRecheck(window.IDRIS.getJob(), part), PART);
  const green = await page.evaluate(() => {
    const row = document.querySelector('#jobContract tr[data-item="f1"]');
    const note = document.querySelector('#jobRecheck');
    return { all: !!document.querySelector('#jobContract .ck-pass-all'),
      state: row && row.getAttribute('data-state'), note: note && note.getAttribute('data-state') };
  });
  check('d. an all-pass recheck turns the panel green', () => {
    ok(green.all, 'no "All checks pass"');
    ok(green.state === 'pass', 'f1 is still ' + green.state);
    ok(green.note === 'pass', 'the note is still ' + green.note);
  });

  // e: a refusal is shown with its reason, and nothing is marked as a pass
  mode = 'refused';
  await page.evaluate((part) => window.IDRIS.jobRecheck(window.IDRIS.getJob(), part), PART);
  const refused = await page.evaluate(() => {
    const n = document.querySelector('#jobRecheck');
    return { state: n && n.getAttribute('data-state'), text: (n && n.textContent) || '',
      all: !!document.querySelector('#jobContract .ck-pass-all') };
  });
  check('e. a refused recheck shows the reason and claims nothing', () => {
    ok(refused.state === 'failed', 'state: ' + refused.state);
    ok(/no locked contract/i.test(refused.text), 'reason: ' + refused.text);
    ok(!refused.all, 'a refused recheck left "All checks pass" on screen');
  });
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
