/* B1: verdict and check display honesty. RAN_NOT_JUDGED and NOT_CHECKED are muted, never green or red. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3014/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && typeof solverCards === 'function', null, { timeout: 60000 });
const got = await page.evaluate(() => {
  const x = { verdict: 'RAN_NOT_JUDGED', checks: [{ name: 'fea_solid_block', status: 'not_checked', value: 1, limit: 2 }] };
  const host = document.createElement('div'); solverCards(x).forEach((c) => host.append(c)); document.body.append(host);
  const y = { verdict: 'PASS', checks: [{ name: 'ok', status: 'pass' }] };
  return { text: host.innerText, green: [...host.querySelectorAll('.st.pass')].map((e) => e.textContent),
    muted: [...host.querySelectorAll('.st.muted')].map((e) => e.textContent), fail: [...host.querySelectorAll('.st.fail')].map((e) => e.textContent),
    vi: verdictInfo(x), vp: verdictInfo(y), cls: stClass('NOT_CHECKED'), cp: stClass('PASS') };
});
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } else console.log('  ok ' + m); };
ok(/RAN_NOT_JUDGED/.test(got.text) && /NOT_CHECKED/.test(got.text), 'verdict and row text are readable');
ok(got.green.length === 0, 'no green element for RAN_NOT_JUDGED/NOT_CHECKED: ' + JSON.stringify(got.green));
ok(got.fail.length === 0, 'not shown as fail: ' + JSON.stringify(got.fail));
ok(got.vi.cls === 'muted' && got.muted.includes('RAN_NOT_JUDGED') && got.muted.includes('NOT_CHECKED'), 'both use muted class: ' + JSON.stringify(got.muted));
ok(got.cp === 'pass' && got.vp.cls === 'pass', 'PASS stays green');
await browser.close();
