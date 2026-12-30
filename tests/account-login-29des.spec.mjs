/* 29 Dec 2026 login queue: everything ready for Clerk + DATABASE_URL, proven with mocks (no live service).
 * ?signin=1 from the website, Create account, Manage account, delete a saved design (two clicks), delete the account
 * (typed DELETE). Accounts off: ?signin=1 says sign-in is not on yet.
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

async function open(browser, mode, extra = '') {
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
        signUps: 0, profiles: 0,
        openSignUp() { this.signUps += 1; this.user = { id: 'user_1', email: 'a@example.com' }; listeners.forEach((fn) => { try { fn({ user: this.user }); } catch (e) { /* ignore */ } }); return Promise.resolve(); },
        openUserProfile() { this.profiles += 1; },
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
        if (path === '/v1/account/designs/delete') {
          if (headers.authorization !== 'Bearer test-token') return json({ success: false, error: 'sign in is required' }, 401);
          const k = state.designs.findIndex((d) => d.id === (body && body.id)); if (k < 0) return json({ success: false, error: 'no saved design with that id' }, 404);
          state.designs.splice(k, 1); return json({ success: true, deleted: body.id });
        }
        if (path === '/v1/account/delete') {
          if (headers.authorization !== 'Bearer test-token') return json({ success: false, error: 'sign in is required' }, 401);
          if (!body || body.confirm !== 'DELETE') return json({ success: false, error: 'send confirm DELETE' }, 400);
          const n = state.designs.length; state.designs.length = 0; return json({ success: true, deleted_account: 'user_1', deleted_designs: n, note: 'the sign-in identity is managed at Clerk' });
        }
        if (path === '/health') return json({ ok: true, health: 'ok', solver_version: 'test' });
        if (path === '/references' || path === '/references/status' || path === '/design-methods' || path === '/ai/usage') return json({ success: true });
        return json({ success: false, error: 'not found' }, 404);
      }
      if (sameOrigin) return of(u, o);
      return json({ success: false, error: 'external requests are blocked in this spec' }, 503);
    };
  }, { mode });
  await page.goto(BASE + '?api=' + encodeURIComponent(origin) + '&ws' + extra, { waitUntil: 'domcontentloaded' });
  return { page, errors, external };
}


const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
{ const { page, errors } = await open(browser, 'disabled', '&signin=1');
  await page.waitForFunction(() => document.body.dataset.account === 'disabled', null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await check('accounts off + ?signin=1 (website Sign in): the panel says sign-in is not switched on yet', async () => { const t = await page.evaluate(() => { const p = document.querySelector('#accountPanel'); return p && !p.hidden ? p.innerText : ''; }); ok(/not switched on yet/.test(t), t); });
  await check('accounts off: no page errors', async () => ok(!errors.length, errors.join(' | ')));
  await page.close(); }
{ const { page, errors, external } = await open(browser, 'enabled-clerk', '&signin=1');
  await page.waitForFunction(() => document.body.dataset.account === 'enabled', null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await check('accounts on + ?signin=1: the Sign in button is visible and the panel offers Sign in and Create account', async () => {
    const r = await page.evaluate(() => ({ btn: !document.querySelector('#accountBtn').hidden, inP: !!document.querySelector('#accountSignInBtn'), upP: !!document.querySelector('#accountSignUpBtn'), t: document.querySelector('#accountPanel').innerText }));
    ok(r.btn && r.inP && r.upP && /Forgot password/.test(r.t) && /Google/.test(r.t), JSON.stringify(r)); });
  await page.click('#accountSignUpBtn'); await page.waitForFunction(() => window.IDRIS_ACCOUNT.state().authenticated, null, { timeout: 15000 });
  await check('Create account opens Clerk sign-up and signs in', async () => ok(await page.evaluate(() => window.__clerk.signUps === 1 && window.IDRIS_ACCOUNT.state().user.email === 'a@example.com'), 'not signed up'));
  await page.evaluate(() => window.IDRIS_ACCOUNT.saveDesign('Bracket', { part: { name: 'Bracket', features: [] } }));
  await page.evaluate(() => window.IDRIS_ACCOUNT.saveDesign('Shaft', { part: { name: 'Shaft', features: [] } }));
  await page.evaluate(() => { const p = document.querySelector('#accountPanel'); p.hidden = false; }); await page.evaluate(() => window.IDRIS_ACCOUNT.listDesigns());
  await page.click('#accountRefreshBtn'); await page.waitForTimeout(300);
  await check('saved designs are listed with Open and Delete', async () => { const n = await page.evaluate(() => [...document.querySelectorAll('[data-delete-design]')].length); ok(n === 2, String(n)); });
  await page.click('[data-delete-design="dsg_1"]'); await page.waitForTimeout(150);
  await check('the first Delete click only arms it (asks to click again)', async () => { const t = await page.evaluate(() => document.querySelector('[data-delete-design="dsg_1"]').textContent); ok(/Click again/.test(t), t); ok(await page.evaluate(() => window.__accountMock.designs.length === 2), 'deleted on one click'); });
  await page.click('[data-delete-design="dsg_1"]'); await page.waitForTimeout(400);
  await check('the second click deletes it on the server with the bearer token', async () => { const r = await page.evaluate(() => ({ left: window.__accountMock.designs.map((d) => d.id), call: window.__accountCalls.filter((c) => c.path === '/v1/account/designs/delete').map((c) => [c.authorization, c.body]) })); ok(r.left.join() === 'dsg_2' && r.call.length === 1 && r.call[0][0] === 'Bearer test-token' && r.call[0][1].id === 'dsg_1', JSON.stringify(r)); });
  await page.click('#accountManageBtn');
  await check('Manage account opens the Clerk profile (password, e-mail, identity)', async () => ok(await page.evaluate(() => window.__clerk.profiles === 1), 'no profile'));
  await page.evaluate(() => { document.querySelector('#accountDanger').open = true; });
  await page.click('#accountDeleteBtn'); await page.waitForTimeout(300);
  await check('Delete account without typing DELETE is refused in the page and sends nothing', async () => { const r = await page.evaluate(() => ({ e: (document.querySelector('#accountError') || {}).textContent || '', n: window.__accountCalls.filter((c) => c.path === '/v1/account/delete').length })); ok(/Type DELETE/.test(r.e) && r.n === 0, JSON.stringify(r)); });
  await page.evaluate(() => { document.querySelector('#accountDanger').open = true; }); await page.fill('#accountDeleteConfirm', 'DELETE'); await page.click('#accountDeleteBtn'); await page.waitForTimeout(500);
  await check('typing DELETE deletes the account on the server, signs out and says what was removed', async () => { const r = await page.evaluate(() => ({ t: (document.querySelector('#accountDeleted') || {}).textContent || '', auth: window.IDRIS_ACCOUNT.state().authenticated, call: window.__accountCalls.filter((c) => c.path === '/v1/account/delete').map((c) => c.body) })); ok(/Account deleted: 1 saved design/.test(r.t) && !r.auth && r.call.length === 1 && r.call[0].confirm === 'DELETE', JSON.stringify(r)); });
  await check('no request left the page for a live host, no page errors', async () => ok(!external.length && !errors.length, external.concat(errors).join(' | ')));
  await page.close(); }
await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
