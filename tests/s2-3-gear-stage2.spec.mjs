/* S2-3 stage 2: the Gear action (module, teeth, face width, bore) builds a measured gear.
 * m2 z20 -> pitch Ø 40, tip Ø 44; kernel measures 44 x 44 x 10 mm (face width). */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3066/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(30000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
await page.goto(URLX, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
const home = page.getByRole('button', { name: 'Open the workspace' });
if (await home.count()) { await home.first().click(); await page.waitForTimeout(700); }
await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => /Features|Fitur/i.test(x.textContent)); if (b) b.click(); });
await page.waitForTimeout(300);
const hasAction = await page.locator('[data-idris-action="gear"]').count();
check('Gear action is present with data-idris-action=gear', () => ok(hasAction > 0, 'no gear action in ribbon'));
await page.click('[data-idris-action="gear"]');
await page.waitForSelector('[data-idris-field="m"]', { timeout: 30000 });
await page.fill('[data-idris-field="m"]', '2');
await page.fill('[data-idris-field="z"]', '20');
await page.fill('[data-idris-field="b"]', '10');
await page.fill('[data-idris-field="bore"]', '8');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[2] - 10) < 0.2, null, { timeout: 180000 });
await page.waitForTimeout(500);
const g = await page.evaluate(() => ({ info: window.__idris.partInfo(), ft: window.__idris.state.part.features[0], checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '', props: document.querySelector('#cadProps') ? document.querySelector('#cadProps').innerText : '', left: document.querySelector('#cadLeft') ? document.querySelector('#cadLeft').innerText : '' }));
check('m2 z20 pitch Ø 40 and tip Ø 44 recorded', () => ok(g.ft.gear && g.ft.gear.pitch_diameter_mm === 40 && g.ft.gear.tip_diameter_mm === 44, JSON.stringify(g.ft && g.ft.gear)));
check('kernel measured tip Ø 44 and face 10', () => ok(Math.abs(g.info.size[0] - 44) < 0.2 && Math.abs(g.info.size[1] - 44) < 0.2 && Math.abs(g.info.size[2] - 10) < 0.2, JSON.stringify(g.info.size)));
/* 24 Dec 2026 (manual assembly test v5, asked by Arya): the gear is now a real 20° involute, so the label says so */
check('gear name and tree/properties note say involute 20°', () => ok(/involute 20°/i.test(g.left) && /involute 20°/i.test(g.props) && !/not involute|bukan involute/i.test(g.left + g.props), (g.left + ' | ' + g.props).slice(0, 400)));
check('mass is marked approximately for simple gear', () => ok(/≈/.test(g.props) || /≈/.test(g.left), (g.props + ' | ' + g.left).slice(0, 400)));
check('feature note reports pitch/tip diameters', () => ok(/pitch Ø 40/.test(g.props) && /tip Ø 44/.test(g.props), g.props.slice(0, 300)));
check('Checks bar shows the measured size', () => ok(/44/.test(g.checks) && /10/.test(g.checks), g.checks));
check('feature tree names the gear', () => ok(/Gear m2 z20/.test(g.left), g.left.slice(0, 200)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
