/* Bagian 3, PR 5 (2 Dec 2026): the work loop's face in the Studio.
 *
 * Rule 11: a variant is never shown as done while a check is red. The server runs the loop; this panel shows what it
 * did — the round, the given numbers with what the kernel measured, what each round tried, a change to a given
 * number with Revert, and "Not finished" with a way to continue.
 *
 * The page is driven through its real UI, with `/chat` and `/design/work-loop` answered by fixtures (no solver, no
 * AI, no kernel on the server):
 *   1. a done report: every given number has a tick, the rounds are listed, the change is shown and Revert undoes it;
 *   2. a not-finished report: the status says so, the red checks and their measured values are shown, and
 *      "Continue working" is offered instead of a done.
 *
 *   python3 -m http.server 3065 &
 *   BASE_URL=http://127.0.0.1:3065/index.html PW=<playwright/index.mjs> node tests/work-loop.spec.mjs
 */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3065/index.html';
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

const FEATURES = [
  { id: 'base', type: 'sketch', p: { prof: 'circle', D: 30, plane: 'XY', at: 'value', off: 0, u: 0, v: 0 } },
  { id: 'body', type: 'push', p: { sketch: 'base', dist: 10, op: 'add' } },
];
const NUMBERS = [
  { k: 'throat_d_mm', value: 30, unit: 'mm', label: 'given', source: 'you' },
  { k: 'wall_mm', value: 3, unit: 'mm', label: 'given', source: 'you' },
  { k: 'bell_length_mm', value: 89.569, unit: 'mm', label: 'computed', source: 'Rao 80 % bell' },
];
const CHAT = {
  success: true, intent: 'discuss', answer: 'Fixture: one revolved body with its labelled numbers.',
  cad: { title: 'Fixture nozzle', material: 'inconel', read_by: 'IDRIS feature recipe (validated)',
    feature_tree: FEATURES, numbers: NUMBERS, missing: [] },
  rung: 'features', fidelity: 'features', numbers: NUMBERS, not_checked: ['strength (FEA)'],
};

const DONE = {
  success: true, status: 'done', rounds: 3, max_rounds: 12,
  message: 'All 2 given number(s) held on round 3.',
  checks: { passed: 2, failed: 0, unmeasured: 0, all_green: true, checks: [
    { id: 'diameter:throat@96', name: 'throat', given: 30, observed: 30.1, state: 'pass', delta: 0.1 },
    { id: 'wall', name: 'wall', given: 3, observed: 3.0, state: 'pass', delta: 0.0 }] },
  history: [
    { n: 1, remedy: null, checks: { all_green: false } },
    { n: 2, remedy: { kind: 'shrink_feature', what: 'bring exit down to the given size' } },
    { n: 3, remedy: { kind: 'change_given', what: 'widen wall to 3 mm, the smallest change that makes the part buildable' } },
  ],
  changed_from_given: [{ field: 'D', old: 20, new: 30, label: 'changed from given', revert_to: 20,
    reason: 'the wall as built is thinner than the engineer\u2019s number', source: 'rule 11', round: 2 }],
  red: [],
};

const NOT_FINISHED = {
  success: true, status: 'not_finished', rounds: 12, max_rounds: 12,
  message: 'Not finished after 12 rounds (the safety limit, not a time limit). 1 of 2 given numbers held; '
    + 'not matched: wall (given 3, measured 1.5). Continue working to take it further; nothing is shown as done.',
  checks: { passed: 1, failed: 1, unmeasured: 0, all_green: false, checks: [
    { id: 'diameter:throat@96', name: 'throat', given: 30, observed: 30.1, state: 'pass' },
    { id: 'wall', name: 'wall', given: 3, observed: 1.5, state: 'fail', delta: -1.5 }] },
  history: [{ n: 12, remedy: { kind: 'change_given#12', what: 'widen wall to 3 mm (a different route: the same remedy was already tried)' } }],
  changed_from_given: [], red: [{ name: 'wall', given: 3, observed: 1.5, state: 'fail' }],
};

let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(loopAnswer) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.addInitScript((fx) => {
    const of = window.fetch;
    window.fetch = async (u, o) => {
      const url = typeof u === 'string' ? u : (u && u.url) || '';
      const isPost = o && String(o.method || 'GET').toUpperCase() === 'POST';
      if (/\/chat$/.test(url) && isPost) {
        return new Response(JSON.stringify(fx.chat), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (/\/design\/work-loop$/.test(url) && isPost) {
        return new Response(JSON.stringify(fx.loop), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return of(u, o);
    };
  }, { chat: CHAT, loop: loopAnswer });
  /* The build runs in the browser kernel. On a loaded CI runner one slow start must not read as a broken page, so
     the message is opened again once, and a real failure says what the page said instead of only "Timeout". */
  let why = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.fill('#inp', 'design a rocket nozzle, inlet 70, throat 30, exit 90 mm');
    await page.press('#inp', 'Enter');
    try {
      await page.waitForFunction(() => document.querySelectorAll('#cadLeft ol.pft li').length >= 2, null, { timeout: 90000 });
      why = null; break;
    } catch (e) {
      why = await page.evaluate(() => ({ rows: document.querySelectorAll('#cadLeft ol.pft li').length,
        part: !!(window.__idris && window.__idris.state && window.__idris.state.part),
        busy: !!(window.__idris && window.__idris.state && window.__idris.state.busy),
        err: (window.__idris && window.__idris.state && window.__idris.state.err) || null,
        said: ((document.querySelector('#chatLog') || document.body).innerText || '').replace(/\s+/g, ' ').slice(-300) })).catch(() => null);
    }
  }
  if (why) throw new Error('the feature tree did not open in 3 tries: ' + JSON.stringify(why) + ' page errors: ' + JSON.stringify(errors.slice(-3)));
  return { page, errors };
}

const runLoop = async (page) => {
  await page.locator('#wlChip').click();
  await page.waitForFunction(() => {
    const p = document.querySelector('#wlPanel');
    return p && !p.classList.contains('hide') && /Round|Putaran/.test((document.querySelector('#wlMeta') || {}).textContent || '');
  }, null, { timeout: 60000 });
};

/* ---- 1. a done report ------------------------------------------------------------------------------------- */
{
  const { page, errors } = await open(DONE);
  await check('the work loop chip appears once the part is built', async () => {
    await page.locator('#wlChip').waitFor({ timeout: 30000 });
    ok(await page.locator('#wlChip').isVisible(), 'the chip is not visible');
  });
  await check('running it shows the round out of the safety limit', async () => {
    await runLoop(page);
    const meta = await page.locator('#wlMeta').innerText();
    ok(/Round 3\/12/.test(meta), 'meta reads: ' + meta.replace(/\n/g, ' | '));
    const status = await page.locator('#wlStatus').innerText();
    ok(/Done|Selesai/i.test(status), 'status reads: ' + status);
  });
  await check('every given number has what the kernel measured and a tick', async () => {
    const row = page.locator('#wlPanel tr[data-name="throat"]');
    const t = await row.innerText();
    ok(/30/.test(t) && /30\.1/.test(t), 'row reads: ' + t.replace(/\n/g, ' | '));
    ok((await row.getAttribute('data-state')) === 'pass', 'state is not pass');
    ok((await page.locator('#wlPanel tr[data-name="wall"]').getAttribute('data-state')) === 'pass', 'wall is not pass');
    ok(/✓/.test(t), 'no tick on the throat row');
  });
  await check('the rounds say what each one tried, and no round repeats the previous idea', async () => {
    const list = await page.locator('#wlPanel .wlrounds').innerText();
    ok(/bring exit down to the given size/.test(list), 'rounds read: ' + list.replace(/\n/g, ' | '));
    ok((await page.locator('#wlPanel .wlrounds li').count()) === 2, 'expected two remedy rounds');
  });
  await check('a changed given number is shown with its old and new value, and Revert undoes it', async () => {
    const chip = page.locator('#wlPanel .wlchange');
    const t = await chip.innerText();
    ok(/D:\s*20\s*→\s*30/.test(t), 'change reads: ' + t.replace(/\n/g, ' | '));
    ok(/Changed from given|Diubah dari given/i.test(await page.locator('#wlPanel .wlchanges').innerText()), 'no label');
    await chip.locator('button', { hasText: /Revert|Kembalikan/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('#wlPanel .wlchange').length === 0, null, { timeout: 20000 });
    ok((await page.locator('#wlPanel .wlchange').count()) === 0, 'the change is still shown after Revert');
  });
  await check('no page error', async () => { ok(errors.length === 0, errors.join(' | ')); });
  await page.close();
}

/* ---- 2. a not-finished report ----------------------------------------------------------------------------- */
{
  const { page, errors } = await open(NOT_FINISHED);
  await check('a loop that ran out of rounds says "Not finished", never done', async () => {
    await runLoop(page);
    const status = await page.locator('#wlStatus').innerText();
    ok(/Not finished|Belum selesai/i.test(status), 'status reads: ' + status);
    const meta = await page.locator('#wlMeta').innerText();
    ok(/not matched: wall/.test(meta), 'the red number is not named: ' + meta.replace(/\n/g, ' | '));
  });
  await check('the red number shows both what was asked and what was measured', async () => {
    const row = page.locator('#wlPanel tr[data-name="wall"]');
    const t = await row.innerText();
    ok(/3/.test(t) && /1\.5/.test(t), 'row reads: ' + t.replace(/\n/g, ' | '));
    ok((await row.getAttribute('data-state')) === 'fail', 'the wall is not marked failed');
    ok(/✗/.test(t), 'no cross on the failed check');
  });
  await check('Continue working is offered, and Run is gone', async () => {
    ok(await page.locator('#wlMore').isVisible(), 'Continue working is hidden');
    ok(!(await page.locator('#wlRun').isVisible()), 'Run is still shown');
  });
  await check('no page error', async () => { ok(errors.length === 0, errors.join(' | ')); });
  await page.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const [n, e] of fails) console.log('FAIL ' + n + ': ' + (e && e.message)); process.exit(1); }
