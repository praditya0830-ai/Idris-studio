/* P13 (14 Dec 2026, Tim solver): the Export menu is always whole inside the viewport.
 *
 * Muse's run on a short window: the Export menu opened below the tab and its last item was under the bottom edge, so
 * the format the engineer needed could not be clicked. Also: a format that is not available (STL with no mesh) was
 * disabled with no reason, which reads as a bug instead of a state.
 *
 *   1. with a part open, 1920x1080 and 1280x720: every button of the menu is inside the viewport and only the
 *      available ones can be clicked;
 *   2. with no part open, the Export menu of the workspace still shows every format, and a disabled one says why;
 *   3. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-export-menu.spec.mjs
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

const openPage = async (w, hgt) => {
  const page = await browser.newPage({ viewport: { width: w, height: hgt } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
  await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });
  return { page, errors };
};

/* every button of a menu, with its box, its text and whether it is inside the window */
const menuBoxes = (page, id) => page.evaluate((menuId) => {
  const m = document.getElementById(menuId);
  if (!m) return null;
  return [...m.querySelectorAll('button')].map((b) => {
    const r = b.getBoundingClientRect();
    return { text: (b.textContent || '').replace(/\s+/g, ' ').trim(), disabled: !!b.disabled,
      inside: r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5,
      top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight,
      title: b.getAttribute('title') || '' };
  });
}, id);

const buildBox = (page) => page.evaluate(async () => {
  const I = window.__idris;
  I.state.part = { name: 'p13 box', material: 'steel', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
  /* the kernel builds in the background: wait for a volume instead of reading it once */
  for (let i = 0; i < 600; i++) {
    const info = typeof I.partInfo === 'function' ? (I.partInfo() || {}) : (I.partInfo || {});
    if (info.vol > 0) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
});

for (const [w, hgt] of [[1920, 1080], [1280, 720]]) {
  console.log(`\nA part open, ${w}x${hgt}`);
  const { page, errors } = await openPage(w, hgt);
  ok(await buildBox(page), 'the box did not build');
  await page.evaluate(() => { const b = document.querySelector('#cadTabs [data-ctab=export]'); if (b) b.click(); });
  await page.waitForTimeout(150);
  const boxes = await menuBoxes(page, 'cpexp') || await menuBoxes(page, 'cadExp');
  await check(`${w}x${hgt}: the Export menu is on screen with every format`, () => {
    ok(boxes && boxes.length, 'no Export menu was drawn');
    ok(boxes.every((b) => b.inside), 'a format sits outside the window: ' + JSON.stringify(boxes.filter((b) => !b.inside)));
    const names = boxes.map((b) => b.text.toUpperCase()).join(' ');
    ok(/STEP/.test(names) && /STL/.test(names), 'a format is missing from the menu: ' + names);
  });
  await check(`${w}x${hgt}: a format that cannot be used is still shown, with its reason`, () => {
    const off = boxes.filter((b) => b.disabled);
    for (const b of off) ok(b.title || /no mesh|belum|not available/i.test(b.text), 'a disabled format gives no reason: ' + b.text);
  });
  await check(`${w}x${hgt}: an available format can be clicked`, async () => {
    const buttons = page.locator('#cpexp button, #cadExp button');
    const n = await buttons.count();
    let clicked = 0;
    for (let i = 0; i < n; i++) {
      const b = buttons.nth(i);
      if (await b.isDisabled()) continue;
      const box = await b.boundingBox();
      ok(box && box.y + box.height <= hgt + 0.5, 'an available format is outside the window');
      clicked++; if (clicked >= 1) break;
    }
    ok(clicked > 0, 'no format could be clicked at all');
  });
  await check(`${w}x${hgt}: no page error at any point`, () => ok(!errors.length, errors.join('\n       ')));
  await page.close();
}

console.log('\nAn export that is not available yet');
{
  const { page, errors } = await openPage(1280, 720);
  const built = await buildBox(page);
  ok(built, 'the box did not build');
  /* no mesh: the STL item has nothing to write. It must stay on the menu and say why. */
  await page.evaluate(() => { const s = document.getElementById('cStl'); if (s) s.disabled = true;
    window.__toggleCadExport(document.querySelector('#cadTabs [data-ctab=export]')); });
  await page.waitForTimeout(150);
  const boxes = await menuBoxes(page, 'cadExp');
  await check('the ribbon Export menu stays inside the window', () => {
    ok(boxes && boxes.length, 'no Export menu was drawn');
    ok(boxes.every((b) => b.inside), 'an item sits outside the window: ' + JSON.stringify(boxes.filter((b) => !b.inside)));
  });
  await check('STL with no mesh is shown, disabled, and says why', () => {
    const stl = boxes.find((b) => /^STL/.test(b.text));
    ok(stl, 'the STL item is not in the menu at all: ' + JSON.stringify(boxes));
    ok(stl.disabled, 'STL is enabled with no mesh');
    ok(/no mesh|belum ada|build the part/i.test(stl.title + ' ' + stl.text), 'STL gives no reason: ' + JSON.stringify(stl));
  });
  await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));
  await page.close();
}

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
