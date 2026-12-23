/* Variant card shows the parts the solver replaced on its own, what still fails and what is not checked (23 Dec 2026). */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => (/127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort()));
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.autoFixBox, null, { timeout: 60000 });
const v = { auto_fixes: [{ what: 'lip seal', shaft: 'Input shaft', from: 'HMS5 RG (NBR)', to: 'TR/5/ML/PTV (PTFE)', why: '15.71 m/s at the lip > 14 m/s for HMS5 RG (NBR)', limit_after: 18, source: 'SKF seal data sheet TR/5/ML/PTV', note: 'max 0.5 bar at the lip' }],
  assembly_checks: { checks: [{ name: 'lip seal Ø25 at 12000 rpm', status: 'pass', message: 'ok' }, { name: 'oil temperature (heat balance)', status: 'fail', message: 'steady oil 112 C > 90 C and no allowed cooling measure', fix: { measure: 'oil cooler' } },
    { name: 'lubrication stage 1: splash below its upper speed', status: 'not_checked', message: 'the upper speed is not on file' }] } };
const t = await page.evaluate((x) => { const el = window.__idris.tools.autoFixBox(x); document.body.append(el); return el.innerText; }, v);
check('replaced part shown with from, to, why and source', () => ok(/HMS5 RG \(NBR\) →/.test(t) && /TR\/5\/ML\/PTV \(PTFE\)/.test(t) && /15\.71 m\/s/.test(t) && /SKF/.test(t), t));
check('what still fails is shown with the solver fix', () => ok(/112 C > 90 C/.test(t) && /oil cooler/.test(t), t));
check('counts are the solver rows', () => ok(/1 (pass|lolos), 1 (fail|gagal), 1 (not checked|belum dicek)/.test(t), t));
const none = await page.evaluate(() => window.__idris.tools.autoFixBox({}));
check('no checks, no box', () => ok(none === null, String(none)));
check('no page error', () => ok(!errs.length, errs.join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nauto-fix-23des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
