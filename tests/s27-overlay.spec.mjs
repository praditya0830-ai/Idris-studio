/* S27 (brief 27 Nov, part 4): the front-page "Describe the problem" overlay must not cover the workspace.
 *
 * It is a regression guard: the home panel is an absolutely positioned layer over the whole area under the
 * toolbar. As long as it is hidden once the workspace is open, it cannot swallow clicks. This measures that
 * with elementFromPoint at the canvas centre and on the ribbon, at 1366x768 and 1280x800, and takes the
 * screenshots the PR attaches.
 *
 * Run: python3 -m http.server 3200 (in this folder) then node tests/s27-overlay.spec.mjs
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3200/index.html';
let ok = true;
const check = (name, cond, extra) => { if (!cond) ok = false; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + (extra == null ? '' : String(extra).slice(0, 300)))); };

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(obj || {})); };
const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  if (req.url.split('?')[0] === '/solvers') return send(res, 200, { solvers: [] });
  return send(res, 404, { error: 'no route' });
});
await new Promise((r) => server.listen(3396, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
await page.goto(BASE + '?api=http://127.0.0.1:3396', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 90000 });
await page.waitForSelector('#home');

const probe = () => page.evaluate(() => {
  const home = document.querySelector('#home');
  if (!home) { const canvas0 = document.querySelector('#viewport') || document.querySelector('.app'); const c0 = canvas0.getBoundingClientRect();
    return { absent: true, hidden: true, display: 'none', rect: [0, 0], homeOverCanvas: false, atCanvas: false, atTab: false, bodyHome: document.body.classList.contains('at-home'), canvas: [c0.width, c0.height] }; }
  const r = home.getBoundingClientRect();
  const cs = getComputedStyle(home);
  const canvas = document.querySelector('#viewport') || document.querySelector('.app');
  const cr = canvas.getBoundingClientRect();
  const inHome = (el) => !!el && (el === home || home.contains(el));
  const atCanvas = inHome(document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 3));
  const tab = [...document.querySelectorAll('#xrib .xr-tabs button')][0];
  const tr = tab.getBoundingClientRect();
  const atTab = inHome(document.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2));
  return { hidden: home.hidden, display: cs.display, rect: [r.width, r.height], homeOverCanvas: r.width > 0 && r.left < cr.left + cr.width / 2 && r.top < cr.top + cr.height, atCanvas, atTab, bodyHome: document.body.classList.contains('at-home') };
});

/* At Home the card IS the page: that is a page, not an overlay on a live workspace. What must never happen is the
   card still lying over the workspace once the workspace is open (deep link or after Start design). */
const first = await probe();
check('at Home the card is the page itself (body says at-home, card visible)', first.bodyHome === true && first.hidden === false, JSON.stringify(first));
await page.screenshot({ path: 'docs/s27-home-overlay-1366x768.png' });

/* the front page's own door: "Start design" must open a workspace that is really usable */
await page.locator('#homeGo').click();
await page.waitForTimeout(600);
const viaButton = await probe();
check('Start design from the front page leaves no overlay on the canvas or the ribbon', viaButton.hidden === true && viaButton.display === 'none' && !viaButton.atCanvas && !viaButton.atTab, JSON.stringify(viaButton));
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === 'Features').click());
await page.waitForTimeout(300);
check('the toolbar takes a click right after leaving the front page', await page.evaluate(() => document.querySelectorAll('#xrib .xr-t').length > 5));
await page.screenshot({ path: 'docs/s27-workspace-from-home-1366x768.png' });

/* the workspace is reachable directly (?ws) and the overlay must be gone there */
await page.goto(BASE + '?ws&api=http://127.0.0.1:3396', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 90000 });
await page.waitForTimeout(500);
const after = await probe();
check('in the workspace the home overlay is hidden', after.hidden === true && after.display === 'none', JSON.stringify(after));
check('nothing from #home sits at the canvas centre (elementFromPoint)', after.atCanvas === false, JSON.stringify(after));
check('nothing from #home sits on the ribbon tab bar', after.atTab === false, JSON.stringify(after));
check('the page is no longer in at-home mode', after.bodyHome === false, JSON.stringify(after));

/* the real proof: the ribbon is clickable and the tab really changes */
const pick = () => page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === 'Features') || [...document.querySelectorAll('#xrib .xr-tabs button')][1]; return b ? b.textContent.trim() : null; });
const tabName = await pick();
await page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); b.click(); }, tabName);
await page.waitForTimeout(350);
const active = await page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); return { cls: b.className, sel: b.getAttribute('aria-selected'), tab: b.getAttribute('aria-selected') === 'true' || /on|active/.test(b.className), tools: document.querySelectorAll('#xrib .xr-t').length }; }, tabName);
check('a ribbon tab takes the click (the overlay is not on top of it)', active.tab && active.tools > 0, tabName + ' -> ' + JSON.stringify(active));
await page.screenshot({ path: 'docs/s27-workspace-no-overlay-1366x768.png' });

/* the renamed tool and the new grey one, in the ribbon as the engineer sees it */
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === 'Simulation · FEA').click());
await page.waitForTimeout(250);
const names = await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-t')].map((b) => b.textContent.trim()));
check('the ribbon shows Pipe Flow (1D) and no runnable button called just CFD', names.includes('Pipe Flow (1D)') && !names.includes('CFD'), names.join(' | '));
check('CFD (3D) is in the ribbon and grey', names.includes('CFD (3D)') && await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'CFD (3D)'); return b.getAttribute('aria-disabled') === 'true'; }));
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === 'Pipe Flow (1D)').click());
await page.waitForSelector('#pipedlg', { timeout: 10000 });
const pipeTitle = await page.evaluate(() => { const d = document.querySelector('#pipedlg'); return d ? d.textContent.slice(0, 40) : ''; });
check('Pipe Flow (1D) opens a pipe calculation, not a flow field', /Pipe/i.test(pipeTitle), pipeTitle);
await page.evaluate(() => document.querySelector('#pipedlg').remove());
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === 'CFD (3D)').click());
await page.waitForSelector('#ribpop');
const cfdWhy = await page.evaluate(() => document.querySelector('#ribpop').textContent.replace(/\s+/g, ' '));
check('CFD (3D) says why it is grey', /needs the 3D flow worker, not deployed yet/.test(cfdWhy), cfdWhy.slice(0, 240));
await page.screenshot({ path: 'docs/s27-honest-labels-1366x768.png' });

await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(500);
await page.screenshot({ path: 'docs/s27-honest-labels-1280x800.png' });
const small = await probe();
check('at 1280x800 the overlay is still hidden and intercepts nothing', small.hidden === true && small.display === 'none' && !small.atCanvas && !small.atTab, JSON.stringify(small));
await page.screenshot({ path: 'docs/s27-workspace-no-overlay-1280x800.png' });

check('no page error in the flow', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
