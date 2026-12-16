/* S2-4: needs_input in executor mode. A motor mount with no bolt pattern stops with a structured question;
 * answering records given with source "jawaban engineer". Cosmetic bracket still builds with labelled assumptions. */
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

/* 1. motor mount without bolt pattern -> needs_input, no invented given pattern, no done/pass claim */
await page.evaluate(() => window.__idris.chat('bikin dudukan motor'));
await page.waitForFunction(() => window.__idris.exec.state().status === 'needs_input', null, { timeout: 15000 });
const ni = await page.evaluate(() => ({
  status: window.__idris.exec.state().status,
  panel: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerText : '',
  html: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerHTML : '',
  dataStatus: document.querySelector('#execPanel') ? document.querySelector('#execPanel').getAttribute('data-status') : '',
  log: window.__idris.actionLog().slice(-3),
  part: window.__idris.state.part,
  answers: window.__idris.exec.state().answers,
}));
check('panel shows status needs_input', () => ok(ni.dataStatus === 'needs_input' && /needs_input/.test(ni.panel), ni.panel.slice(0, 240)));
check('structured question asks for bolt pattern or motor', () => ok(/bolt_pattern/.test(ni.html) && /pola baut|bolt pattern/i.test(ni.panel), ni.panel.slice(0, 240)));
check('log records result needs_input', () => ok(ni.log.some((e) => e.result === 'needs_input' && /needs_input/.test(e.detail)), JSON.stringify(ni.log)));
check('no geometry and no given pattern invented before answer', () => ok(!ni.part && Object.keys(ni.answers).length === 0, JSON.stringify({ part: !!ni.part, answers: ni.answers })));

/* answer: recorded given with source "jawaban engineer" */
await page.fill('[data-exec-answer="bolt_pattern"]', 'NEMA 23: 4x M5, PCD 47.14');
await page.click('#execPanel [data-idris-action="answer"]');
await page.waitForFunction(() => window.__idris.exec.state().status === 'answered', null, { timeout: 10000 });
const ans = await page.evaluate(() => ({ state: window.__idris.exec.state(), panel: document.querySelector('#execPanel').innerText, log: window.__idris.actionLog().slice(-2) }));
check('answer is recorded given with source jawaban engineer', () => ok(ans.state.answers.bolt_pattern && ans.state.answers.bolt_pattern.origin.kind === 'given' && /jawaban engineer|engineer answer/i.test(ans.state.answers.bolt_pattern.origin.source), JSON.stringify(ans.state.answers)));
check('panel shows the recorded answer', () => ok(/bolt_pattern/.test(ans.panel) && /jawaban engineer|engineer answer/i.test(ans.panel), ans.panel.slice(0, 240)));

/* 2. agent opens Shape via data-idris-action and fills L/W/H without data-idris-origin -> assumed, not built from brief */
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's2br2', name: 'Bracket', material: 'aluminium', features: [] }); });
await page.waitForTimeout(500);
await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => /Features|Fitur/i.test(x.textContent)); if (b) b.click(); });
await page.waitForTimeout(300);
if (await page.locator('[data-idris-action="shape:box"]').count()) await page.click('[data-idris-action="shape:box"]');
else await page.evaluate(() => { window.__idris.tools.partTool('shape', { kind: 'box' }); });
await page.waitForSelector('[data-idris-field="L"]', { timeout: 30000 });
await page.fill('[data-idris-field="L"]', '80');
await page.fill('[data-idris-field="W"]', '60');
await page.fill('[data-idris-field="H"]', '5');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[0] - 80) < 0.01, null, { timeout: 180000 });
await page.waitForSelector('#featureSources', { timeout: 30000 });
await page.waitForTimeout(400);
const br = await page.evaluate(() => ({
  origins: [...document.querySelectorAll('#featureSources tr[data-size]')].map((r) => r.getAttribute('data-origin')),
  brief: window.__idris.exec.brief('bracket 120×80 tebal 8 baja, 4 lubang M8'),
  motorWithPattern: window.__idris.exec.brief('dudukan motor NEMA 23 4x M5 PCD 47.14'),
  size: window.__idris.partInfo().size,
}));
check('agent form bracket has assumed rows only', () => ok(br.origins.length >= 3 && br.origins.every((o) => o === 'assumed'), JSON.stringify(br)));
check('brief keyword returns null (no part built)', () => ok(br.brief === null && br.motorWithPattern === null && Math.abs(br.size[0] - 80) < 0.01, JSON.stringify(br)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
