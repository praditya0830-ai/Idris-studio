/* L5 of 15 Dec 2026: accounts stage 1 in the Studio, with no live service.
 *
 * All HTTP API calls are answered by a fetch mock injected before the page loads; all external hosts (fonts,
 * Clerk CDN, the deployed solver) are blocked and recorded, so the spec proves the page never reaches them.
 * The three cases are: accounts disabled (no button, no Clerk script), enabled with no Clerk object yet (button
 * appears, nothing loaded until sign-in), and enabled with a mocked Clerk (sign-in sends the bearer token, saves a
 * design, signs out).
 *
 *   python3 -m http.server 3000 &
 *   BASE=http://127.0.0.1:3000/index.html PW=<playwright/index.mjs> node tests/account-stage1.spec.mjs
 */
const BASE = process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const origin = new URL(BASE).origin;

let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

async function open(browser, mode) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [];
  const external = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('http') && !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) {
      // the page's existing font link is not an account call; block it (no live request) but do not count it
      if (!/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)) external.push(u);
      return route.abort();
    }
    return route.continue();
  });
  await page.addInitScript(({ mode }) => {
    window.__accountCalls = [];
    const state = { users: {}, designs: [] };
    window.__accountMock = state;
    if (mode === 'enabled-clerk') {
      const listeners = [];
      window.__clerk = {
        loaded: false, loadOpts: null, user: null, opened: 0, token: 'test-token',
        load(opts) { this.loaded = true; this.loadOpts = opts || null; return Promise.resolve(); },
        addListener(fn) { listeners.push(fn); },
        openSignIn() { this.opened += 1; this.user = { id: 'user_1', email: 'a@example.com' };
          listeners.forEach((fn) => { try { fn({ user: this.user }); } catch (e) { /* ignore */ } }); return Promise.resolve(); },
        signOut() { this.user = null; listeners.forEach((fn) => { try { fn({ user: null }); } catch (e) { /* ignore */ } }); return Promise.resolve(); },
        session: { getToken() { return Promise.resolve(window.__clerk.user ? window.__clerk.token : null); } },
      };
      window.Clerk = window.__clerk;
    }
    const of = window.fetch.bind(window);
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
    window.fetch = async (u, o) => {
      const url = typeof u === 'string' ? u : (u && u.url) || '';
      const method = String((o && o.method) || 'GET').toUpperCase();
      let path = '';
      try { path = new URL(url, location.href).pathname; } catch (e) { path = url; }
      const sameOrigin = url.startsWith(location.origin) || url.startsWith('/');
      const headers = {};
      try { new Headers((o && o.headers) || {}).forEach((v, k) => { headers[k.toLowerCase()] = v; }); } catch (e) { /* none */ }
      let body = null;
      try { if (o && typeof o.body === 'string') body = JSON.parse(o.body); } catch (e) { body = o && o.body; }
      if (path.startsWith('/v1/account') || path === '/health' || path.startsWith('/references') || path === '/ai/usage' || path === '/design-methods') {
        window.__accountCalls.push({ url, path, method, authorization: headers.authorization || '', body });
        if (path === '/v1/account/config') {
          if (mode === 'disabled') return json({ success: true, enabled: false, auth: 'clerk', publishable_key: null });
          return json({ success: true, enabled: true, auth: 'clerk', database: 'sqlite',
            publishable_key: 'pk_test_ZXhhbXBsZS5jbGVyay5hY2NvdW50cy5kZXYk' });
        }
        if (path === '/v1/account') {
          if (headers.authorization !== 'Bearer test-token') return json({ success: false, error: 'sign in is required' }, 401);
          return json({ success: true, user: { id: 'user_1', email: 'a@example.com' } });
        }
        if (path === '/v1/account/designs') {
          if (headers.authorization !== 'Bearer test-token') return json({ success: false, error: 'sign in is required' }, 401);
          if (method === 'POST') {
            const d = { id: 'dsg_' + (state.designs.length + 1), name: (body && body.name) || 'Untitled design',
              payload: body && body.payload, created_at: '2026-12-15T05:00:00Z', updated_at: '2026-12-15T05:00:00Z' };
            state.designs.unshift(d);
            return json({ success: true, design: d });
          }
          return json({ success: true, designs: state.designs.slice(), user_id: 'user_1' });
        }
        if (path === '/health') return json({ ok: true, health: 'ok', solver_version: 'test' });
        if (path === '/references' || path === '/references/status' || path === '/design-methods' || path === '/ai/usage') return json({ success: true });
        return json({ success: false, error: 'not found' }, 404);
      }
      if (sameOrigin) return of(u, o);
      return json({ success: false, error: 'external requests are blocked in this spec' }, 503);
    };
  }, { mode });
  await page.goto(BASE + '?api=' + encodeURIComponent(origin) + '&ws', { waitUntil: 'domcontentloaded' });
  return { page, errors, external };
}

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

/* 1. accounts off: no button, no Clerk script, no authenticated call */
{
  const { page, errors, external } = await open(browser, 'disabled');
  await check('accounts disabled: the sign-in button is absent and no Clerk script is loaded', async () => {
    await page.waitForFunction(() => window.IDRIS_ACCOUNT && window.__accountCalls.some((c) => c.path === '/v1/account/config'));
    const st = await page.evaluate(() => ({ cfg: window.IDRIS_ACCOUNT.config(), calls: window.__accountCalls.slice(),
      btn: document.querySelector('#accountBtn'), clerkScripts: document.querySelectorAll('script[data-idris-clerk], script[src*="clerk"]').length,
      hidden: !document.querySelector('#accountBtn') || document.querySelector('#accountBtn').hidden }));
    ok(st.cfg.enabled === false, 'config should be disabled: ' + JSON.stringify(st.cfg));
    ok(st.hidden && st.clerkScripts === 0, 'the button or Clerk script appeared while accounts are disabled');
    ok(!st.calls.some((c) => c.path === '/v1/account' || c.path.startsWith('/v1/account/designs')), 'an account route was called while disabled');
    ok(external.length === 0, 'external request(s) were attempted: ' + external.join(' | '));
    ok(errors.length === 0, 'page errors: ' + errors.join(' | '));
  });
  await page.close();
}

/* 2. accounts enabled, no Clerk object: the button appears, Clerk is not fetched until the engineer clicks */
{
  const { page, errors, external } = await open(browser, 'enabled-noclerk');
  await check('accounts enabled: the button appears, and nothing calls Clerk or /v1/account yet', async () => {
    await page.waitForFunction(() => window.IDRIS_ACCOUNT && document.body.dataset.account === 'enabled');
    const btn = page.locator('#accountBtn');
    ok(await btn.isVisible(), 'the sign-in button is not visible');
    ok((await btn.innerText()).trim() === 'Sign in', 'button label: ' + (await btn.innerText()));
    const n = await page.evaluate(() => ({ scripts: document.querySelectorAll('script[src*="clerk"], script[data-idris-clerk]').length,
      authed: window.__accountCalls.filter((c) => c.path.startsWith('/v1/account') && c.path !== '/v1/account/config').length }));
    ok(n.scripts === 0, 'Clerk was loaded before the engineer asked to sign in');
    ok(n.authed === 0, 'an authenticated route was called before sign-in');
    ok(external.length === 0, 'external request(s) were attempted: ' + external.join(' | '));
    ok(errors.length === 0, 'page errors: ' + errors.join(' | '));
  });
  await page.close();
}

/* 3. enabled + mocked Clerk: sign in sends the bearer token, save lists with the token, sign out clears it */
{
  const { page, errors, external } = await open(browser, 'enabled-clerk');
  await check('sign-in: Clerk opens, the token is sent as Bearer, and the account is shown', async () => {
    await page.waitForFunction(() => document.body.dataset.account === 'enabled' && document.querySelector('#accountBtn'));
    await page.click('#accountBtn');
    await page.waitForFunction(() => window.IDRIS_ACCOUNT.state().authenticated);
    const got = await page.evaluate(() => ({ cl: { loaded: window.__clerk.loaded, opts: window.__clerk.loadOpts, opened: window.__clerk.opened },
      calls: window.__accountCalls.filter((c) => c.path === '/v1/account') }));
    ok(got.cl.opened === 1, 'openSignIn was not called');
    ok(got.cl.loaded === true, 'Clerk.load was not called');
    ok(got.cl.opts && String(got.cl.opts.publishableKey || '').startsWith('pk_test_'), 'Clerk.load did not get the publishable key');
    ok(got.calls.length >= 1 && got.calls.every((c) => c.authorization === 'Bearer test-token'), 'the account call had no Bearer token');
    ok(/a@example\.com/.test(await page.locator('#accountBtn').innerText()), 'the header does not show the signed-in email');
    ok(await page.locator('#accountPanel').isVisible(), 'the account panel is still hidden');
    ok(/a@example\.com/.test(await page.locator('#accountWho').innerText()), 'the panel does not show the user');
  });
  await check('saving a design sends the bearer token and the design appears in the panel', async () => {
    await page.click('#accountSaveBtn');
    await page.waitForFunction(() => window.IDRIS_ACCOUNT.state().designs.length === 1);
    const posts = await page.evaluate(() => window.__accountCalls.filter((c) => c.path === '/v1/account/designs' && c.method === 'POST'));
    ok(posts.length === 1 && posts[0].authorization === 'Bearer test-token', 'save did not carry the Bearer token: ' + JSON.stringify(posts));
    ok(posts[0].body && posts[0].body.name && posts[0].body.payload, 'save body is missing name or payload: ' + JSON.stringify(posts[0].body));
    await page.waitForFunction(() => !!document.querySelector('#accountDesigns li'));
    ok((await page.locator('#accountDesigns li').count()) >= 1, 'the saved design is not listed');
  });
  await check('sign out returns the button to Sign in and clears the panel', async () => {
    await page.click('#accountSignOutBtn');
    await page.waitForFunction(() => !window.IDRIS_ACCOUNT.state().authenticated);
    ok((await page.locator('#accountBtn').innerText()).trim() === 'Sign in', 'the button still names the old user');
    ok(!(await page.locator('#accountPanel').isVisible()), 'the panel stayed open after sign out');
    ok(await page.evaluate(() => window.__clerk.user === null), 'Clerk.signOut was not called');
  });
  await check('no external request and no page error in the enabled flow', async () => {
    ok(external.length === 0, 'external request(s) were attempted: ' + external.join(' | '));
    ok(errors.length === 0, 'page errors: ' + errors.join(' | '));
  });
  await page.close();
}

/* 4. open saved design: GET /v1/account/designs returns payload.part with features: [], Open loads it and closes panel */
{
  const { page, errors, external } = await open(browser, 'enabled-clerk');
  await check('open saved design: clicking Open loads payload.part into editor and closes the account panel', async () => {
    await page.waitForFunction(() => document.body.dataset.account === 'enabled' && document.querySelector('#accountBtn') && window.__idris && typeof window.__idris.openPart === 'function');
    await page.evaluate(() => {
      window.__accountMock.designs.push({
        id: 'dsg_open_1',
        name: 'SavedBracket',
        payload: { part: { name: 'SavedBracket', material: 'aluminium', features: [] }, saved_at: '2026-12-21T10:00:00Z' },
        created_at: '2026-12-21T10:00:00Z',
        updated_at: '2026-12-21T10:00:00Z',
      });
    });
    await page.click('#accountBtn');
    await page.waitForFunction(() => window.IDRIS_ACCOUNT.state().authenticated);
    await page.waitForSelector('[data-open-design="dsg_open_1"]');
    const gets = await page.evaluate(() => window.__accountCalls.filter((c) => c.path === '/v1/account/designs' && c.method === 'GET'));
    ok(gets.length >= 1 && gets.every((c) => c.authorization === 'Bearer test-token'), 'list did not carry the Bearer token: ' + JSON.stringify(gets));
    await page.click('[data-open-design="dsg_open_1"]');
    await page.waitForFunction(() => window.__idris && window.__idris.state && window.__idris.state.part && window.__idris.state.part.name === 'SavedBracket');
    const res = await page.evaluate(() => ({
      partName: window.__idris.state.part.name,
      features: window.__idris.state.part.features,
      panelHidden: document.getElementById('accountPanel').hidden,
      expanded: document.getElementById('accountBtn').getAttribute('aria-expanded'),
    }));
    ok(res.partName === 'SavedBracket', 'unexpected opened part name: ' + res.partName);
    ok(Array.isArray(res.features) && res.features.length === 0, 'expected empty features array: ' + JSON.stringify(res.features));
    ok(res.panelHidden === true && !(await page.locator('#accountPanel').isVisible()), 'account panel stayed open after Open');
    ok(res.expanded === 'false', 'expected aria-expanded="false" after Open, got: ' + res.expanded);
    ok(external.length === 0, 'external request(s) were attempted: ' + external.join(' | '));
    ok(errors.length === 0, 'page errors: ' + errors.join(' | '));
  });
  await page.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { for (const [n, e] of fails) console.log('FAIL ' + n + ': ' + (e && e.message)); process.exit(1); }

/* B2: the Clerk script is pinned to an exact version, never a floating major. */
import fs from 'node:fs';
const acctSrc = fs.readFileSync(new URL('../account.js', import.meta.url), 'utf8');
if (!/@clerk\/clerk-js@\d+\.\d+\.\d+\//.test(acctSrc)) { console.error('FAIL clerk-js version is not pinned'); process.exit(1); }
if (/@clerk\/clerk-js@\d+\//.test(acctSrc)) { console.error('FAIL clerk-js uses a floating major'); process.exit(1); }
console.log('  ok   Clerk script pinned to exact version');
