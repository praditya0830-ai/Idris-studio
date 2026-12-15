/* S2-4: needs_input in executor mode. A motor mount with no bolt pattern stops with a structured question;
 * answering records given with source "jawaban engineer". Cosmetic bracket still builds with labelled assumptions. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3066/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || '/tmp/pw3/node_modules/playwright/index.mjs';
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

/* 2. bikin braket (cosmetic) still builds with labelled assumptions, not stuck */
await page.evaluate(() => window.__idris.chat('bikin braket'));
await page.waitForFunction(() => window.__idris.exec.state().status === 'built_assumed', null, { timeout: 20000 });
await page.waitForSelector('#featureSources', { timeout: 120000 });
const br = await page.evaluate(() => ({ status: window.__idris.exec.state().status, origins: [...document.querySelectorAll('#featureSources tr[data-size]')].map((r) => r.getAttribute('data-origin')), dataStatus: document.querySelector('#execPanel').getAttribute('data-status') }));
check('bracket builds with assumptions and does not stop', () => ok(br.status === 'built_assumed' && br.origins.length >= 6 && br.origins.every((o) => o === 'assumed'), JSON.stringify(br)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
