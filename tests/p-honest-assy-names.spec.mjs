/* E8 (16 Dec 2026, Tim solver): part and component names are unique, and Rename opens an input.
 *
 * Briefs 85-92 showed every newly made part named "Part1" and the Rename button doing nothing visible (a browser
 * prompt). New parts now get Part1..PartN (or a unique name when a named part already exists), inserted components
 * whose names clash with a different geometry get a suffix, and both the assembly Rename and the component Rename
 * open a real input dialog in the page.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-assy-names.spec.mjs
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
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => {
  try { localStorage.clear(); } catch (e) { /* storage */ }
  document.body.classList.remove('at-home');
  const hm = document.querySelector('#home'); if (hm) hm.remove();
  window.__promptCalled = 0;
  window.prompt = () => { window.__promptCalled++; return null; };
});

const buildPart = async (L) => {
  await page.evaluate(async (len) => {
    const I = window.__idris;
    I.tools.startPart();
    I.state.part.features.push({ id: 'b1', type: 'shape', p: { kind: 'box', L: len, W: 30, H: 10, x: 0, y: 0, z: 0, op: 'add' } });
    await I.tools.rebuildPart(true);
  }, L);
  await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 100; }, null, { timeout: 120000 });
  return page.evaluate(() => ({ name: window.__idris.state.part.name, id: window.__idris.state.part.id }));
};

const p1 = await buildPart(40);
const p2 = await buildPart(55);
console.log('\nNew part names');
await check('the first new part is Part1 and the second is Part2', () => {
  ok(p1.name === 'Part1', 'first part name: ' + p1.name);
  ok(p2.name === 'Part2', 'second part name: ' + p2.name);
});
await check('both parts are saved under different names', async () => {
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('idris-parts') || '[]').map((x) => x.name));
  ok(saved.includes('Part1') && saved.includes('Part2'), JSON.stringify(saved));
});

/* assembly: one component from the current part, then an inserted part whose name clashes with different geometry */
await page.evaluate(async () => {
  const I = window.__idris;
  const other = JSON.parse(JSON.stringify(I.state.part));
  I.asm.start();
  other.features[0].p.L = 70;
  I.asm.insert(other);
  I.asm.insert(JSON.parse(JSON.stringify(other)));
});
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === 3 && a.info.every((x) => x.ok); }, null, { timeout: 120000 });
const comps1 = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.name));
console.log('\nInserted component names');
await check('a clashing name with different geometry gets a suffix, an identical copy keeps the same name', () => {
  ok(comps1[0] === 'Part2', 'source component: ' + comps1[0]);
  ok(comps1[1] === 'Part2 2', 'clashing copy: ' + comps1[1]);
  ok(comps1[2] === 'Part2 2', 'identical copy: ' + comps1[2]);
});

/* rename a component through the real button and input */
await page.evaluate(() => { const I = window.__idris, a = I.asm.state(); I.asm.select(a.comps[0].cid); });
await page.waitForSelector('#assyCompRename', { state: 'attached', timeout: 20000 });
await page.evaluate(() => document.querySelector('#assyCompRename').click());
await page.waitForSelector('#assyRenameInput', { timeout: 10000 });
const dlg1 = await page.evaluate(() => ({ val: document.querySelector('#assyRenameInput').value, tag: document.querySelector('#assyRenameDlg').tagName }));
console.log('\nRename component');
await check('Rename component opens an input with the current name', () => {
  ok(dlg1.tag === 'DIV', 'dialog tag: ' + dlg1.tag);
  ok(dlg1.val === 'Part2', 'input value: ' + dlg1.val);
});
await page.fill('#assyRenameInput', 'Housing');
await page.click('#assyRenameSave');
await page.waitForTimeout(300);
await check('the renamed component is updated in the state and in the assembly tree', async () => {
  const r = await page.evaluate(() => ({ name: window.__idris.asm.state().comps[0].name,
    tree: document.querySelector('#cadLeft').innerText }));
  ok(r.name === 'Housing', 'state name: ' + r.name);
  ok(/Housing/.test(r.tree), 'tree: ' + r.tree.slice(0, 200));
});

/* rename the assembly through the button too: also a real input, no prompt() */
await page.evaluate(() => document.querySelector('#assyRenameBtn').click());
await page.waitForSelector('#assyRenameInput', { timeout: 10000 });
await page.fill('#assyRenameInput', 'Workbench 1');
await page.click('#assyRenameSave');
await page.waitForTimeout(300);
console.log('\nRename assembly');
await check('Rename assembly opens an input and updates the assembly name', async () => {
  const r = await page.evaluate(() => ({ name: window.__idris.asm.state().name, crumb: document.querySelector('#cadCrumb').innerText,
    prompted: window.__promptCalled }));
  ok(r.name === 'Workbench 1', 'assembly name: ' + r.name);
  ok(/Workbench 1/.test(r.crumb), 'crumb: ' + r.crumb);
  ok(r.prompted === 0, 'window.prompt was called ' + r.prompted + ' time(s)');
});
await check('no page error at any point', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
