/* IDRIS Trace + Witness in the Studio (22 Dec 2026, Tim solver; UI of solver #222). No live service: every API call
 * is answered by a fetch mock in the page, shaped like trace_ext/trace_store answer (tests/test_trace_witness.py).
 * Checks: a saved design has History and Share; History lists the versions and compares one with the latest (changed
 * paths shown); Share sends {design_id, permission, expires_days} with the bearer token and shows the link once, as
 * ?review=<token>; the review page opens that version read-only without signing in, lists the comments and sends a
 * new one (comment links only); a bad token says the link is not valid. */
const BASE = process.env.BASE || process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW || process.env.PW_MODULE || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const origin = new URL(BASE).origin;
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const PART = { name: 'Bracket', material: 'steel', features: [{ id: 'b1', type: 'shape', p: { kind: 'box', L: 80, W: 40, H: 6, x: 0, y: 0, z: 0, op: 'add' } }] };

async function open(browser, query) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.route('**/*', (route) => { const u = route.request().url(); return (u.startsWith('http') && !u.startsWith(origin)) ? route.abort() : route.continue(); });
  await page.addInitScript(({ PART }) => {
    window.__calls = [];
    const listeners = [];
    window.Clerk = window.__clerk = { loaded: true, user: { id: 'user_1', email: 'a@example.com' }, load() { return Promise.resolve(); }, addListener(fn) { listeners.push(fn); },
      openSignIn() { return Promise.resolve(); }, signOut() { return Promise.resolve(); }, session: { getToken: () => Promise.resolve('test-token') } };
    const comments = [{ author: 'Ana', text: 'Check the hole edge distance', created_at: '2026-12-22T10:00:00Z' }];
    const of = window.fetch.bind(window);
    const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
    window.fetch = async (u, o) => {
      const url = typeof u === 'string' ? u : (u && u.url) || '';
      let path = '', q = ''; try { const x = new URL(url, location.href); path = x.pathname; q = x.search; } catch (e) { path = url; }
      const method = String((o && o.method) || 'GET').toUpperCase(), h = {};
      try { new Headers((o && o.headers) || {}).forEach((v, k) => { h[k] = v; }); } catch (e) { /* none */ }
      let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { body = null; }
      if (path.startsWith('/v1/')) {
        window.__calls.push({ path, q, method, auth: h.authorization || '', body });
        const authed = h.authorization === 'Bearer test-token';
        if (path === '/v1/account/config') return json({ success: true, enabled: true, auth: 'clerk', publishable_key: 'pk_test_ZXhhbXBsZS5jbGVyay5hY2NvdW50cy5kZXYk' });
        if (path === '/v1/account') return authed ? json({ success: true, user: { id: 'user_1', email: 'a@example.com' } }) : json({ success: false }, 401);
        if (path === '/v1/account/designs') return authed ? json({ success: true, designs: [{ id: 'dsg_1', name: 'Bracket', payload: { part: PART }, updated_at: '2026-12-22T11:00:00Z' }] }) : json({ success: false }, 401);
        if (path === '/v1/account/designs/dsg_1/versions') return authed ? json({ success: true, design_id: 'dsg_1', branched_from: null,
          versions: [{ version: 1, verdict: 'not_checked', note: null, created_at: '2026-12-21T09:00:00Z' }, { version: 2, verdict: 'pass', note: null, created_at: '2026-12-22T11:00:00Z' }] }) : json({ success: false }, 401);
        if (path === '/v1/account/designs/dsg_1/diff') return authed ? json({ success: true, a: 1, b: 2, verdict: { a: 'not_checked', b: 'pass' },
          diff: { added: {}, removed: {}, changed: { 'part.features.0.p.H': { from: 5, to: 6 } }, same: false } }) : json({ success: false }, 401);
        if (path === '/v1/account/reviews' && method === 'POST') return authed ? json({ success: true, link: { token: 'tok_ABC123', design_id: body.design_id, version: 2, permission: body.permission, expires_at: '2027-01-05T00:00:00Z' }, path: '/v1/review/tok_ABC123' }) : json({ success: false }, 401);
        if (path === '/v1/review/tok_ABC123') return json({ success: true, review: { name: 'Bracket', version: 2, verdict: 'pass', payload: { part: PART }, permission: 'comment', comments: comments.slice(), read_only: true } });
        if (path.startsWith('/v1/review/') && method === 'GET') return json({ success: false, error: 'not found' }, 404);
        if (path === '/v1/review/comment') { if (body.token !== 'tok_ABC123') return json({ success: false }, 404); const c = { author: body.author || 'reviewer', text: body.text }; comments.push(c); return json({ success: true, comment: c }); }
        return json({ success: false, error: 'not found' }, 404);
      }
      if (url.startsWith(location.origin) || url.startsWith('/')) return of(u, o);
      return json({ success: false }, 503);
    };
  }, { PART });
  await page.goto(BASE + '?api=' + encodeURIComponent(origin) + '&ws' + (query || ''), { waitUntil: 'domcontentloaded' });
  return { page, errors };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
{
  const { page, errors } = await open(browser, '');
  await page.waitForFunction(() => window.IDRIS_ACCOUNT && window.IDRIS_ACCOUNT.state().authenticated, null, { timeout: 30000 });
  await page.evaluate(() => { const p = document.getElementById('accountPanel'); if (p) p.hidden = false; return window.IDRIS_ACCOUNT.listDesigns(); });
  await page.evaluate(() => window.IDRIS_ACCOUNT.showHistory('dsg_1'));
  const hist = await page.evaluate(() => (document.querySelector('#accountHistory') || {}).innerText || '');
  check('History lists both versions, newest first, with their verdicts', () => ok(/2 version/.test(hist) && hist.indexOf('v2') < hist.indexOf('v1') && /pass/.test(hist) && /not_checked/.test(hist), hist));
  await page.click('#accountHistory [data-compare="1"]'); await page.waitForTimeout(300);
  const diff = await page.evaluate(() => (document.querySelector('#accountDiff') || {}).innerText || '');
  check('Compare v1 with the latest shows the changed path and both verdicts', () => ok(/v1 → v2: 1 changed/.test(diff) && /part\.features\.0\.p\.H: 5 → 6/.test(diff) && /not_checked → pass/.test(diff), diff));
  await page.click('#accountDesigns [data-share="dsg_1"]');
  await page.selectOption('#accountSharePerm', 'comment'); await page.fill('#accountShareDays', '14');
  await page.click('#accountShareGo'); await page.waitForTimeout(300);
  const call = await page.evaluate(() => window.__calls.filter((c) => c.path === '/v1/account/reviews').pop());
  const url = await page.evaluate(() => (document.querySelector('#accountShareUrl') || {}).value || '');
  check('Share sends design, permission and expiry with the bearer token', () => ok(call && call.auth === 'Bearer test-token' && call.body.design_id === 'dsg_1' && call.body.permission === 'comment' && call.body.expires_days === 14, JSON.stringify(call)));
  check('the review link is shown once, as ?review=<token>', () => ok(/\?review=tok_ABC123$/.test(url), url));
  check('no page error (owner)', () => ok(!errors.length, errors.join(' | ')));
  await page.close();
}
{
  const { page, errors } = await open(browser, '&review=tok_ABC123');
  await page.waitForSelector('#reviewTitle', { timeout: 30000 });
  await page.waitForFunction(() => window.__idris && window.__idris.partInfo && window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 60000 }).catch(() => null);
  const t = await page.evaluate(() => document.querySelector('#reviewBar').innerText);
  const vol = await page.evaluate(() => (window.__idris.partInfo() || {}).vol);
  check('the review page opens v2 read-only without signing in', () => ok(/Review · Bracket · v2 · pass · read-only/.test(t) && Math.abs(vol - 80 * 40 * 6) < 1e-6, `${t.slice(0, 200)} · vol ${vol}`));
  const reviewCall = await page.evaluate(() => window.__calls.find((c) => c.path === '/v1/review/tok_ABC123'));
  check('the review call carries no token of any account', () => ok(reviewCall && !reviewCall.auth, JSON.stringify(reviewCall)));
  check('the existing comment is listed', () => ok(/Ana: Check the hole edge distance/.test(t), t));
  await page.fill('#reviewAuthor', 'Bo'); await page.fill('#reviewText', 'Fillet the inside corner'); await page.click('#reviewSend'); await page.waitForTimeout(300);
  const t2 = await page.evaluate(() => document.querySelector('#reviewComments').innerText);
  check('a new comment is sent and listed', () => ok(/Bo: Fillet the inside corner/.test(t2), t2));
  check('no page error (reviewer)', () => ok(!errors.length, errors.join(' | ')));
  await page.close();
}
{
  const { page } = await open(browser, '&review=tok_WRONG');
  await page.waitForSelector('#reviewError', { timeout: 30000 });
  const t = await page.evaluate(() => document.querySelector('#reviewError').innerText);
  check('a wrong or revoked token says the link is not valid', () => ok(/not valid/.test(t), t));
  await page.close();
}
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\ntrace-witness-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
