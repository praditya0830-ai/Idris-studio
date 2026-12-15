/* P3 (14 Dec 2026, Tim solver): a tool click always shows that tool's form, in every layout and every screen.
 *
 * Muse's 14 Dec test (Android and desktop 1920, CAD and Classic layouts) clicked a tool and the left panel showed the
 * Tree page - "Part tersimpan / Saved parts" - instead of the tool's Properties form.
 *
 * Four combinations (1920x959 and 412x915, CAD and Classic) and three tools (Box, Hole Wizard, Fillet). For each:
 *   1. the Properties form of THAT tool is on screen (its own field is visible: L for Box, d for Hole, r for Fillet);
 *   2. the Edit page is the page selected in the left panel and "Saved parts" is not what the panel shows;
 *   3. the form is not hidden behind the chat on a phone;
 *   4. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-tool-form.spec.mjs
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

const TOOLS = [['Box', 'L'], ['Hole Wizard', 'D'], ['Fillet', 'r']];
const VIEWS = [
  ['desktop CAD 1920x959', { width: 1920, height: 959 }, 'cad'],
  ['desktop Classic 1920x959', { width: 1920, height: 959 }, 'classic'],
  ['phone CAD 412x915', { width: 412, height: 915 }, 'cad'],
  ['phone Classic 412x915', { width: 412, height: 915 }, 'classic'],
];

/* what a person sees in the left panel: the form's own field, the visible panel text, the selected page */
const seen = (k) => {
  const pr = document.querySelector('#cadProps');
  if (!pr) return { panel: false, field: false, text: '', page: null, chat: false };
  const box = (document.querySelector('#lpScroll') || pr).getBoundingClientRect(), r = pr.getBoundingClientRect();
  const panel = r.width > 0 && r.height > 0 && r.right > box.left + 2 && r.left < box.right - 2;
  const el = pr.querySelector(`.pform input[data-k="${k}"], .pform select[data-k="${k}"]`);
  const fr = el ? el.getBoundingClientRect() : null;
  const field = !!(el && fr && fr.width > 0 && fr.height > 0 && fr.bottom > 0 && fr.top < innerHeight &&
    fr.right > 0 && fr.left < innerWidth);
  /* the honest question: does the chat really sit on top of the form's own field? */
  const chat = (() => {
    const ch = document.querySelector('#chat'); if (!ch || !fr) return false;
    const cr = ch.getBoundingClientRect();
    if (!(cr.width > 0 && cr.height > 0)) return false;
    return !(fr.right < cr.left || fr.left > cr.right || fr.bottom < cr.top || fr.top > cr.bottom);
  })();
  return { panel, field, text: (pr.innerText || '').replace(/\s+/g, ' ').trim(),
    page: (document.querySelector('#lppEdit') || {}).getAttribute ? document.querySelector('#lppEdit').getAttribute('aria-hidden') : null,
    chat };
};

for (const [label, vp, lay] of VIEWS) {
  console.log('\n' + label);
  const page = await browser.newPage({ viewport: vp });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
  await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

  /* a part with a body, so Hole Wizard and Fillet open their own form instead of asking for one */
  await page.evaluate(async () => {
    const I = window.__idris;
    I.state.part = { name: 'p3 box', material: 'steel', features: [
      { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] };
    await I.tools.rebuildPart(true);
  });
  await page.waitForFunction(() => { const i = window.__idris.partInfo(); return !!i && i.vol > 1000; }, null, { timeout: 120000 });
  await page.evaluate((l) => { const b = document.querySelector(`#laySeg button[data-lay="${l}"]`); if (b) b.click(); }, lay);
  await page.waitForTimeout(400);

  for (const [tool, key] of TOOLS) {
    await check(label + ' · ' + tool + ' shows its own form', async () => {
      /* every ribbon tab in turn, until the tool's own button is on screen: a spec must not guess which tab holds it */
      const hit = await page.evaluate((n) => {
        for (const t of document.querySelectorAll('#xrib .xr-tabs button')) {
          t.click();
          const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => ((x.querySelector('.xr-n') || {}).textContent || '').trim() === n);
          if (b) { b.click(); return true; }
        }
        return false;
      }, tool);
      ok(hit, 'the ' + tool + ' button could not be clicked');
      await page.waitForTimeout(700);
      const s = await page.evaluate(seen, key);
      ok(s.panel, tool + ': the Properties panel is not on screen: ' + s.text.slice(0, 120));
      ok(s.field, tool + ': the field ' + key + ' of the form is not on screen: ' + s.text.slice(0, 140));
      ok(s.page === 'false', tool + ': the Edit page is not the selected page (aria-hidden=' + s.page + ')');
      ok(!/Saved parts|Part tersimpan/i.test(s.text), tool + ': the panel shows the Tree page, not the form: ' + s.text.slice(0, 140));
      ok(!s.chat, tool + ': the chat covers the form on this screen');
    });
  }
  await check(label + ' · no page error', () => ok(!errors.length, errors.join('\n       ')));
  await page.close();
}

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
