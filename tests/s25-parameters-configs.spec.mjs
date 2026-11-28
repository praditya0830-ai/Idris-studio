/* S25 (brief 27 Nov, part 2): Parameters and Configurations in the real page, building with the real kernel.
 *
 * A box L × 60 × 10 with L held by the parameter `t*2` is driven through the panels: change t and the volume
 * follows (the kernel measured it), a bad parameter name is refused before anything is written, S / M / L are
 * saved from real values, switching to M writes M's values back and rebuilds, the report body names the active
 * configuration with its values, and the .idris.json download carries both configurations and the active name.
 *
 * Run: python3 -m http.server 3200 (in this folder) then
 *      node tests/s25-parameters-configs.spec.mjs
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3200/index.html';
let ok = true;
const check = (name, cond, extra) => { if (!cond) ok = false; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + (extra == null ? '' : extra))); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= Math.abs(b) * tol;

/* ---------------- mock solver: only /report/part answers ---------------- */
const calls = { report: [] };
const send = (res, code, obj, type) => { res.writeHead(code, { 'Content-Type': type || 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(type ? obj : JSON.stringify(obj || {})); };
const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = req.url.split('?')[0];
    if (req.method === 'POST' && url === '/report/part') { calls.report.push(JSON.parse(body || '{}')); return send(res, 200, { html: '<html><body><p id="ok">report</p></body></html>' }); }
    return send(res, 404, { error: 'no route ' + req.method + ' ' + url });
  });
});
await new Promise((r) => server.listen(3398, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(BASE + '?api=http://127.0.0.1:3398', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 90000 });
await page.getByRole('button', { name: /Open the workspace/i }).click();
await page.waitForTimeout(400);

await page.evaluate(async () => {
  const I = window.__idris;
  I.state.part = { id: 'p25', name: 'plate', material: 'aluminium', params: [{ name: 't', value: 20, unit: 'mm' }], configs: [],
    features: [{ id: 'b1', type: 'shape', p: { kind: 'box', L: 't*2', W: 60, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
});
const vol0 = await page.evaluate(() => window.__idris.partInfo().vol);
check('the expression t*2 drives the kernel (20 → box 40 × 60 × 10)', near(vol0, 24000, 0.001), vol0);

/* ---------------- Parameters ---------------- */
await page.evaluate(() => window.__idris.tools.paramTool());
await page.waitForSelector('#paramdlg');
await page.locator('#paramdlg input[aria-label="Parameter value"]').first().fill('25');
await page.getByRole('button', { name: 'Apply and rebuild' }).click();
await page.waitForFunction(() => { const v = window.__idris.partInfo() && window.__idris.partInfo().vol; return v && Math.abs(v - 30000) < 10; }, null, { timeout: 20000 });
check('a new value rebuilds every step that names it (25 → 50 × 60 × 10)', true);
check('the step has no error', await page.evaluate(() => !window.__idris.state.part.features[0].err), await page.evaluate(() => window.__idris.state.part.features[0].err));

await page.locator('#paramdlg input[aria-label="Parameter name"]').first().fill('1bad');
await page.getByRole('button', { name: 'Apply and rebuild' }).click();
await page.waitForSelector('#paramdlg .warnbox.bad');
const refused = await page.evaluate(() => ({ msg: document.querySelector('#paramdlg .warnbox.bad').textContent, p: JSON.parse(JSON.stringify(window.__idris.state.part.params)), vol: window.__idris.partInfo().vol }));
check('a bad name is refused before anything is written', /Parameters not saved/.test(refused.msg) && refused.p[0].name === 't' && near(refused.vol, 30000, 0.001), JSON.stringify(refused));
await page.locator('#paramdlg input[aria-label="Parameter name"]').first().fill('t');
await page.evaluate(() => document.querySelector('#paramdlg').remove());

/* ---------------- Configurations: S / M / L ---------------- */
await page.evaluate(() => window.__idris.tools.configTool());
await page.waitForSelector('#configdlg');
await page.locator('#configdlg button[data-cfg="M"]').click();
await page.waitForFunction(() => document.querySelectorAll('#configdlg .config-row').length === 1, null, { timeout: 10000 });
check('Save as M stores the real values and makes M active', await page.evaluate(() => { const p = window.__idris.state.part; return p.config === 'M' && p.configs[0].values.t === 25; }), await page.evaluate(() => JSON.stringify(window.__idris.state.part.configs)));
check('M is marked active in the panel', await page.evaluate(() => /Active/.test(document.querySelector('#configdlg .config-row[data-name="M"]').textContent)));
await page.evaluate(() => document.querySelector('#configdlg').remove());

await page.evaluate(() => window.__idris.tools.paramTool());
await page.locator('#paramdlg input[aria-label="Parameter value"]').first().fill('30');
await page.getByRole('button', { name: 'Apply and rebuild' }).click();
await page.waitForFunction(() => { const v = window.__idris.partInfo() && window.__idris.partInfo().vol; return v && Math.abs(v - 36000) < 10; }, null, { timeout: 20000 });
check('a hand edit drops the M label instead of keeping a sticker', await page.evaluate(() => { const p = window.__idris.state.part; return p.config === '' && /no longer match configuration/.test(document.querySelector('#paramdlg').textContent); }), await page.evaluate(() => JSON.stringify({ config: window.__idris.state.part.config, text: document.querySelector('#paramdlg').textContent.slice(-300) })));
await page.evaluate(() => document.querySelector('#paramdlg').remove());

await page.evaluate(() => window.__idris.tools.configTool());
await page.locator('#configdlg button[data-cfg="S"]').click();
await page.waitForFunction(() => document.querySelectorAll('#configdlg .config-row').length === 2, null, { timeout: 10000 });
check('S and M are both stored, S active', await page.evaluate(() => { const p = window.__idris.state.part; return p.configs.map((c) => c.name).sort().join(',') === 'M,S' && p.config === 'S' && p.configs.find((c) => c.name === 'S').values.t === 30; }), await page.evaluate(() => JSON.stringify(window.__idris.state.part.configs)));

await page.locator('#configdlg .config-row[data-name="M"] button').first().click();
await page.waitForFunction(() => { const v = window.__idris.partInfo() && window.__idris.partInfo().vol; return v && Math.abs(v - 30000) < 10; }, null, { timeout: 20000 });
check('Use M writes M’s values back and the kernel rebuilds (30 → 25)', await page.evaluate(() => { const p = window.__idris.state.part; return p.config === 'M' && p.params[0].value === 25; }));
check('the panel says which configuration is active', await page.evaluate(() => /Active configuration: M/.test(document.querySelector('#configdlg').textContent)));
await page.evaluate(() => { const p = document.querySelector('#asmPanel'); if (p) p.scrollTop = p.scrollHeight; });
await page.screenshot({ path: 'docs/s25-configurations-1366x768.png' });
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(250);
await page.screenshot({ path: 'docs/s25-configurations-1280x800.png' });
await page.setViewportSize({ width: 1366, height: 768 });

/* ---------------- report names the active configuration ---------------- */
await page.evaluate(() => window.__idris.tools.partReport(window.__idris.state.part));
await page.waitForFunction(() => true);
for (let i = 0; i < 50 && !calls.report.length; i++) await page.waitForTimeout(200);
const rb = calls.report[0] || {};
check('POST /report/part carries the active configuration and its values', rb.configuration && rb.configuration.name === 'M' && rb.configuration.values.t === 25, JSON.stringify(rb.configuration));
check('the report cad block names the configuration too', rb.cad && rb.cad.configuration === 'M', JSON.stringify(rb.cad && rb.cad.configuration));

/* ---------------- .idris.json carries configs + active name ---------------- */
await page.evaluate(() => window.__idris.tools.configTool());
const dl = page.waitForEvent('download', { timeout: 15000 });
await page.getByRole('button', { name: 'Download .idris.json' }).click();
const file = await dl;
const path = await file.path();
const json = JSON.parse(await (await import('node:fs/promises')).readFile(path, 'utf8'));
check('.idris.json holds both configurations and the active name', json.part && json.part.configs.length === 2 && json.part.config === 'M', JSON.stringify(json.part && { configs: json.part.configs.map((c) => c.name), config: json.part.config }));

check('no page error in the whole flow', errors.length === 0, errors.slice(0, 4).join(' | '));
console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
