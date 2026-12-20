/* Sentry for the Studio (20 Dec 2026): sentry-lite.js.
 * Mock ingest (page.route on *.ingest.sentry.io) records the envelopes. Checks: with no DSN nothing is sent; with a DSN
 * an uncaught error and a rejected promise are sent once each to /api/<project>/envelope/ with sentry_key; the message
 * is scrubbed (no brief text, no numbers run, no e-mail); no query string, cookie or brief leaves the page; at most 20
 * events; a host that is not the official Studio sends nothing; a failing ingest never breaks the page. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const DSN = 'https://abc123key@o99.ingest.sentry.io/4242';
async function open({ dsn = null, hosts = null, failIngest = false } = {}) {
  const page = await browser.newPage();
  const sent = [], errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*.ingest.sentry.io/**', async (route) => { sent.push({ url: route.request().url(), body: route.request().postData() || '' });
    return failIngest ? route.abort('connectionrefused') : route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await page.addInitScript(([d, h]) => { if (d) window.__idrisSentryDsn = d; if (h) window.__idrisSentryHosts = h; }, [dsn, hosts]);
  await page.goto(BASE + '?brief=secret-brief-text', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  return { page, sent, errors };
}
const throwLater = (page, msg) => page.evaluate((m) => { setTimeout(() => { throw new TypeError(m); }, 0); }, msg);

{ const { page, sent } = await open();
  await throwLater(page, 'no dsn'); await page.waitForTimeout(800);
  check('no DSN: nothing is sent', () => ok(sent.length === 0, `${sent.length} sent`)); await page.close(); }

{ const { page, sent } = await open({ dsn: DSN, hosts: ['127.0.0.1'] });
  await throwLater(page, "bad brief 'make a bracket 120 x 80 x 20 mm with 4 M6 holes please' by arya@example.com 15 kW 6000 rpm 8 200 200 150");
  await page.evaluate(() => { Promise.reject(new RangeError('promise fault')); });
  await throwLater(page, "bad brief 'make a bracket 120 x 80 x 20 mm with 4 M6 holes please' by arya@example.com 15 kW 6000 rpm 8 200 200 150");
  await page.waitForTimeout(1200);
  const evs = sent.map((s) => JSON.parse(s.body.split('\n')[2]));
  check('DSN: the uncaught error and the rejected promise are sent once each', () => ok(sent.length === 2 && evs.some((e) => e.exception.values[0].type === 'TypeError') && evs.some((e) => e.exception.values[0].type === 'RangeError'), `${sent.length}: ${JSON.stringify(evs.map((e) => e.exception.values[0].type))}`));
  check('to /api/4242/envelope/ with sentry_key, no other query', () => ok(sent.every((s) => /\/api\/4242\/envelope\/\?sentry_key=abc123key&sentry_version=7/.test(s.url)), sent[0] && sent[0].url));
  const v = evs.find((e) => e.exception.values[0].type === 'TypeError').exception.values[0].value;
  check('message scrubbed: no brief text, no run of design numbers, no e-mail', () => ok(!/bracket|arya@|6000/.test(v) && /\[text\]/.test(v) && /\[email\]/.test(v), v));
  check('no query string, cookie or brief anywhere in the event', () => ok(sent.every((s) => !/secret-brief-text|cookie/i.test(s.body)), 'leak'));
  check('stack frames are file, function, line and column only', () => ok(evs.every((e) => e.exception.values[0].stacktrace.frames.every((f) => Object.keys(f).every((k) => ['function', 'filename', 'lineno', 'colno', 'in_app'].includes(k)))), JSON.stringify(evs[0].exception.values[0].stacktrace.frames.slice(0, 2))));
  for (let i = 0; i < 30; i++) await throwLater(page, 'flood ' + i);
  await page.waitForTimeout(1500);
  check('at most 20 events per page load', () => ok(sent.length === 20, `${sent.length} sent`));
  await page.close(); }

{ const { page, sent } = await open({ dsn: DSN });
  await throwLater(page, 'wrong host'); await page.waitForTimeout(800);
  check('a host that is not the official Studio sends nothing', () => ok(sent.length === 0, `${sent.length} sent`)); await page.close(); }

{ const { page, sent, errors } = await open({ dsn: DSN, hosts: ['127.0.0.1'], failIngest: true });
  await page.evaluate(() => window.idrisReport(new Error('caught fault'), 'spec'));
  await page.waitForTimeout(800);
  const alive = await page.evaluate(() => !!window.__idris && document.readyState === 'complete');
  check('a caught error is reported (kind caught) and a failing ingest never breaks the page', () => ok(sent.length === 1 && /"kind":"caught"/.test(sent[0].body) && alive && !errors.some((m) => /sentry|envelope/i.test(m)), `${sent.length} ${errors.join('|')}`));
  await page.close(); }

await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nsentry-lite: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
