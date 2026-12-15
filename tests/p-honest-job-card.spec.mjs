/* P2 (14 Dec 2026, Tim solver): the progress card stops when the job stops.
 *
 * Muse's 14 Dec test: a job that ended in `ai_unavailable` or `failed` left the card saying "IDRIS is designing"
 * with a timer and a Stop button, and no banner. The page polled a finished job for ever, so the card pretended to
 * work. This spec drives the real page against the feed mock (tests/feed-mock-server.py), which is told to end the
 * job in that state with a deliberately technical error string, and checks:
 *
 *   1. `ai_unavailable` and `failed` both stop the card: no Stop button, no timer;
 *   2. a banner shows the end state;
 *   3. an `ai_unavailable` banner is the human sentence, never the mock's 401/JSON text, and never a key;
 *   4. no page error at any point.
 *
 *   FEED_BASE_URL=http://127.0.0.1:3001 PW=... node tests/p-honest-job-card.spec.mjs
 */
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

const FEED = process.env.FEED_BASE_URL || 'http://127.0.0.1:3001';
const CHROME = process.env.CHROME || (process.env.HOME + '/.cache/ms-playwright/' +
  'chromium-' + (process.env.PW_VERSION || '1187') + '/chrome-linux/chrome');
const HUMAN = /Otak AI IDRIS sedang tidak bisa dihubungi|cannot be reached/i;
const FORBIDDEN = /401|x-api-key|authentication_error|\{|\}/;

let pass = 0; const fails = [];
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };

const launch = process.env.CHROME
  ? { executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
  : { args: ['--no-sandbox'] };
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

const setMode = (mode) => page.request.get(FEED + '/__mode?value=' + encodeURIComponent(mode));
const start = (brief) => page.evaluate((m) => window.__idris.design.start(m, 1), brief);
const card = () => page.evaluate(() => {
  const box = document.querySelector('#jobPanel');
  if (!box) return null;
  const txt = (box.innerText || '').replace(/\s+/g, ' ').trim();
  return {
    text: txt,
    stop: !![...box.querySelectorAll('#jobStop')].find((b) => b.offsetParent !== null),
    timer: !![...box.querySelectorAll('#jobTimer,#jobIdle')].find((b) => b.offsetParent !== null),
    banners: [...box.querySelectorAll('.warnbox')].map((w) => (w.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
    status: window.__idris.design.job() ? String(window.__idris.design.job().status) : null,
  };
});
/* the card must not start a new poll, and the timer text must not move: two reads 3 s apart */
const frozen = async () => {
  const a = await card(); await page.waitForTimeout(3000); const b = await card();
  ok(a && b && a.text === b.text, 'the card kept changing:\n       ' + (a && a.text) + '\n       ' + (b && b.text));
};

for (const [mode, brief] of [['ai_unavailable', 'a mounting bracket 80 mm wide'], ['failed', 'a flange 60 mm']]) {
  console.log('\nA job that ends in ' + mode);
  await setMode(mode);
  await page.goto(FEED + '/index.html?ws', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.design, null, { timeout: 120000 });
  await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });
  await start(brief);
  await page.waitForFunction(() => { const j = window.__idris.design.job(); return !!j && j.status !== 'running'; },
    null, { timeout: 60000 });
  await page.waitForTimeout(500);

  await check(mode + ': the card stops with no Stop button', async () => {
    const c = await card();
    ok(c, 'no card was drawn');
    ok(c.stop === false, 'the Stop button is still there on a finished job');
  });
  await check(mode + ': the timer is gone', async () => {
    const c = await card();
    ok(c.timer === false, 'the timer is still drawn:\n       ' + c.text);
  });
  await check(mode + ': a banner shows the end state', async () => {
    const c = await card();
    ok(c.banners.length > 0, 'no banner: ' + c.text);
  });
  await check(mode + ': the card does not move for 3 s', frozen);
  if (mode === 'ai_unavailable') {
    await check('ai_unavailable: the banner is the human sentence', async () => {
      const c = await card();
      const all = c.banners.join(' | ');
      ok(HUMAN.test(all), 'the banner is not the human sentence:\n       ' + all);
      ok(!FORBIDDEN.test(all), 'the banner carries a raw code or JSON:\n       ' + all);
    });
    await check('ai_unavailable: no key and no HTTP code anywhere on the card', async () => {
      const c = await card();
      ok(!FORBIDDEN.test(c.text), 'the card shows technical text:\n       ' + c.text);
    });
  }
}
await check('no page error at any point', () => { ok(!errors.length, errors.join('\n       ')); });

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
