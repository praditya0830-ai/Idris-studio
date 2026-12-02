/* The Studio's live activity feed (Bagian 5), driven against the fixture solver in tests/feed-mock-server.py.
 *
 * What it checks: the feed shows the solver's rows in order, Thinking opens and closes, the timer runs, the
 * "Still thinking" line appears after 60 s of silence (fake time), a message typed during the job is queued and
 * sent after it, Stop asks the solver to stop, and a finished job folds the feed into "See reasoning".
 *
 *   python3 tests/feed-mock-server.py 3000 &
 *   BASE_URL=http://127.0.0.1:3000 node tests/live-activity-feed.spec.mjs
 *   PW=/path/to/playwright/index.mjs   (default /tmp/pw/node_modules/playwright/index.mjs)
 *
 * Every row and number on screen comes from tests/fixtures/design-job-events.json; no real part was measured.
 */
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const fs = await import('node:fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/design-job-events.json', import.meta.url), 'utf8'));
const results = [];
const check = async (name, fn) => { try { await fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });

// ---------------------------------------------------------------- 1. feed, thinking, timer, queue, reasoning
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errs = [], chats = [], stops = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.route('**/chat', async (r) => { chats.push(await r.request().postDataJSON()); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, intent: 'discuss', answer: 'Queued message received.', reply: 'Queued message received.', suggestions: [], questions: [] }) }); });
  /* the page's stop must also reach the fixture server, which is what the next poll reads (status stopped) */
  await page.route('**/design/job/feed-1/stop', async (r) => {
    stops.push(r.request().url());
    await fetch(BASE + '/design/job/feed-1/stop', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"stopped":true}' });
  });

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idris && window.__idris.design);
  await page.evaluate(() => window.__idris.design.start('bracket 120 x 80 x 6 mm aluminium, CNC', 5));

  await page.waitForSelector('#jobFeed li', { timeout: 15000 });
  const titles = await page.$$eval('#jobFeed li b', (n) => n.map((x) => x.textContent.trim()));
  await check('the feed shows the rows in the solver\'s order', () => eq(titles.slice(0, 4).join(' | '), FIX.batches[0].events.map((e) => e.title).join(' | '), 'first rows'));

  const timer1 = await page.textContent('#jobTimer');
  await page.waitForTimeout(2200);
  const timer2 = await page.textContent('#jobTimer');
  await check('the timer counts real seconds', () => { if (!/Working for/.test(timer1)) throw new Error('no timer: ' + timer1); if (timer1 === timer2) throw new Error(`it did not move: ${timer1}`); });

  const think = page.locator('#jobFeed details').first();
  await think.locator('summary').click();
  await check('Thinking opens on click', async () => { if (!(await think.evaluate((d) => d.open))) throw new Error('it did not open'); });
  await think.locator('summary').click();
  await check('Thinking closes again', async () => { if (await think.evaluate((d) => d.open)) throw new Error('it stayed open'); });

  await page.fill('#inp', 'make the wall 8 mm');
  await page.press('#inp', 'Enter');
  await page.waitForTimeout(300);
  const panel = await page.textContent('#jobPanel');
  await check('a message typed during the job is queued, not sent', () => { if (!/1 message\(s\) queued/.test(panel)) throw new Error(panel.slice(0, 200)); eq(chats.length, 0, 'no chat while running'); });
  const ph = await page.getAttribute('#inp', 'placeholder');
  await check('the composer says a follow-up is queued', () => { if (!/queued/.test(ph)) throw new Error(ph); });

  await page.waitForSelector('.job-reason', { timeout: 40000 });
  const reason = await page.textContent('.job-reason summary');
  await check('a finished job folds the feed into "See reasoning"', () => { if (!/See reasoning \(\d+ steps, \d+ min\)/.test(reason)) throw new Error(reason); });

  await page.waitForFunction(() => /Queued message received/.test(document.body.innerText), null, { timeout: 20000 });
  await check('the queued message is sent after the job finishes', () => { if (!chats.length) throw new Error('no chat was sent'); eq(chats[0].message, 'make the wall 8 mm', 'queued text'); });

  await check('no page errors', () => { if (errs.length) throw new Error(errs.join('\n')); });
  await page.screenshot({ path: 'docs/live-feed-1366.png' });
  await page.close();
}

// ---------------------------------------------------------------- 2. Stop keeps the work
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const stops = [];
  await page.route('**/design/job/feed-1/stop', async (r) => { stops.push(r.request().url()); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"stopped":true}' }); });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idris && window.__idris.design);
  await page.evaluate(() => window.__idris.design.start('bracket 120 x 80 x 6 mm aluminium, CNC', 5));
  await page.waitForSelector('#jobStop', { timeout: 15000 });
  await page.click('#jobStop');
  await page.waitForTimeout(300);
  await check('Stop asks the solver to stop', () => { eq(stops.length, 1, 'stop posts'); if (!/\/design\/job\/feed-1\/stop$/.test(stops[0])) throw new Error(stops[0]); });
  await page.waitForFunction(() => /Design job stopped/.test(document.querySelector('#jobPanel')?.innerText || ''), null, { timeout: 20000 });
  await check('the panel says the job stopped', () => {});
  await page.screenshot({ path: 'docs/live-feed-1280x800.png' });
  await page.close();
}

// ---------------------------------------------------------------- 3. 60 s of silence, with fake time
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.clock.install({ time: new Date('2026-12-01T09:00:00Z') });
  await page.route('**/design/job', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"job_id":"still-1"}' }); });
  await page.route('**/design/job/still-1/events*', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"events":[],"next_after":0}' }); });
  await page.route('**/design/job/still-1', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"status":"running","elapsed_s":65}' }); });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__idris && window.__idris.design);
  await page.evaluate(() => window.__idris.design.start('bracket 120 x 80 x 6 mm aluminium, CNC', 5));
  await page.waitForSelector('#jobTimer');
  await page.clock.runFor(61000);
  const idle = await page.textContent('#jobIdle');
  await check('after 60 s without an event it says so, and invents no progress', () => { if (!/Still thinking — last activity 1m 0\d s ago/.test(idle)) throw new Error(idle); });
  await page.close();
}

await browser.close();
const bad = results.filter(([ok]) => !ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
if (bad.length) { console.log(bad.map(([, n, e]) => `FAIL ${n}: ${e && e.message}`).join('\n')); process.exit(1); }
