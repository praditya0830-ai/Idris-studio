/* P6 (14 Dec 2026, Tim solver): the small dishonest spots in the Studio's own furniture.
 *
 *   1. the `say` entry of the action log cut a sentence in the middle of a word ("editab"); a cut one must now end at
 *      a space, with "…", and its text must be an exact prefix of what the chat says;
 *   2. the Copy button of the Log panel says "Tersalin" for 2 s, and its label is never empty;
 *   3. Export STEP answers with a toast that names the file;
 *   4. #doneMark sits inside the viewport (absolute), not fixed over the controls of a narrow screen.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-log-and-toast.spec.mjs
 */
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const CHROME = process.env.CHROME || null;
let pass = 0; const fails = [];
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch(CHROME
  ? { executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
  : { args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

console.log('\nThe say entry');
await page.evaluate(() => window.__idris.tools.startPart());
await page.waitForTimeout(800);
await check('a long sentence is kept whole or cut at a space', async () => {
  const d = await page.evaluate(() => {
    const rows = window.__idris.actionLog().filter((e) => e.action === 'say');
    const last = rows[rows.length - 1];
    const chat = [...document.querySelectorAll('#chat .msg.ai')].map((m) => (m.innerText || '').replace(/\s+/g, ' ').trim());
    return { detail: last ? last.detail : null, chat };
  });
  ok(d.detail, 'no say entry in the action log');
  if (/…$/.test(d.detail)) {
    const body = d.detail.slice(0, -1);
    const hit = d.chat.find((t) => t.includes(body));
    ok(hit, 'the cut text is not a prefix of what the chat says:\n       ' + body.slice(-40));
    const at = hit.indexOf(body) + body.length;
    ok(hit[at] === ' ', 'the sentence was cut inside a word: …' + hit.slice(Math.max(0, at - 12), at + 12));
  } else {
    ok(d.detail.length <= 240, 'the entry is longer than 240 characters and was not cut');
  }
  ok(!/\s[a-z]{1,5}$/.test(d.detail.slice(0, -1)), 'the entry ends with a piece of a word: ' + d.detail.slice(-20));
});

console.log('\nThe Copy button of the Log panel');
await check('it says Tersalin for 2 s and goes back to Salin', async () => {
  await page.evaluate(() => document.querySelector('#bLog').click());
  await page.waitForTimeout(300);
  const label0 = await page.evaluate(() => document.querySelector('#logCopy').textContent.trim());
  ok(label0 && /Salin|Copy/.test(label0), 'the label is not the copy label: ' + JSON.stringify(label0));
  await page.evaluate(() => document.querySelector('#logCopy').click());
  await page.waitForTimeout(400);
  const said = await page.evaluate(() => document.querySelector('#logCopy').textContent.trim());
  ok(said && /Tersalin|Copied/.test(said), 'the button gives no feedback: ' + JSON.stringify(said));
  await page.waitForTimeout(2200);
  const back = await page.evaluate(() => document.querySelector('#logCopy').textContent.trim());
  ok(back && /Salin|Copy/.test(back), 'the label did not come back after 2 s: ' + JSON.stringify(back));
  ok(back.length > 0, 'the label became empty');
});

console.log('\nExport STEP');
await check('the toast names the file', async () => {
  await page.evaluate(async () => {
    const I = window.__idris;
    I.state.part = { name: 'p6 box', material: 'steel', features: [
      { id: 'b1', type: 'shape', p: { kind: 'box', L: 30, W: 30, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
    await I.tools.rebuildPart(true);
  });
  await page.waitForFunction(() => { const i = window.__idris.partInfo(); return !!i && i.vol > 1000; }, null, { timeout: 120000 });
  const tab = await page.evaluate(() => (window.__idris.ribbon().find((t) => t.n === 'Export STEP') || {}).tab);
  ok(tab, 'no Export STEP tool in the ribbon');
  await page.evaluate((t) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === t); if (b) b.click(); }, tab);
  await page.waitForTimeout(250);
  const hit = await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'Export STEP'); if (!b) return false; b.click(); return true; });
  ok(hit, 'the Export STEP button could not be clicked');
  await page.waitForTimeout(1200);
  const toast = await page.evaluate(() => { const t = document.querySelector('#sayToast'); return t ? (t.innerText || '').replace(/\s+/g, ' ').trim() : null; });
  ok(toast, 'no toast after Export STEP');
  ok(/p6_box\.step/.test(toast), 'the toast does not name the file: ' + toast);
});

console.log('\n#doneMark');
await check('it sits inside the viewport, not fixed over the window', async () => {
  const d = await page.evaluate(() => {
    const dm = document.querySelector('#doneMark'), vp = document.querySelector('#viewport');
    if (!dm) return null;
    const a = dm.getBoundingClientRect(), b = vp.getBoundingClientRect();
    return { inside: dm.parentElement === vp, pos: getComputedStyle(dm).position,
      within: a.left >= b.left - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1 };
  });
  ok(d, 'no #doneMark');
  ok(d.inside, '#doneMark is not a child of #viewport');
  ok(d.pos === 'absolute', '#doneMark is ' + d.pos);
  ok(d.within, '#doneMark is not inside the viewport box');
});
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
