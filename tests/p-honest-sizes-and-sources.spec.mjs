/* P8 (14 Dec 2026, Tim solver): "Sizes and their sources" reads the variant's contract rows.
 *
 * Muse's chat run: the panel was empty on a chat design, while the contract beside it held every size. The panel kept
 * reading `tree.numbers`, which a chat result does not send; since solver #159 every contract row carries
 * `provenance` (`given`, `standard:<name>`, `catalog:<src>`, `assumed`, `computed`).
 *
 *   1. a variant whose contract states tebal 3, tinggi 60, lebar 40 (given) and Ø9 for M8 (standard: ISO 273): the
 *      panel shows every one of them with that source;
 *   2. a tree that carries its own numbers and no contract still shows them (the old path is kept);
 *   3. a tree with neither says so, with the reason - an empty panel is never silent;
 *   4. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-sizes-and-sources.spec.mjs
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
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

const CONTRACT = { items: [
  { id: 'thickness', kind: 'dimension', quote: 'pelat baja 3 mm', value: 3, unit: 'mm', value_mm: 3, provenance: 'given', label: 'given' },
  { id: 'height', kind: 'dimension', quote: 'tinggi 60', value: 60, unit: 'mm', value_mm: 60, provenance: 'given', label: 'given' },
  { id: 'width', kind: 'dimension', quote: 'lebar 40', value: 40, unit: 'mm', value_mm: 40, provenance: 'given', label: 'given' },
  { id: 'hole_m8', kind: 'feature', quote: 'dua lubang M8', value: 'M8', unit: null, value_mm: 9, bolt: 'M8',
    d_source: 'ISO 273', provenance: 'standard:ISO 273', label: 'assumed', assumed_why: 'the tap drill is the table\u2019s' },
  { id: 'lang', kind: 'language', quote: 'in English', value: 'en', provenance: 'given' },
] };

/* a part whose tree the solver sent, with the job it came from beside it */
const openWith = (opts) => page.evaluate(async ({ contract, numbers }) => {
  const I = window.__idris;
  if (window.__setDesignJob) window.__setDesignJob(contract ? { id: 'job-p8', contract } : null);
  I.state.part = { name: 'p8 bracket', material: 'steel', fromJob: !!contract,
    features: [{ id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 3, x: 0, y: 0, z: 0, op: 'add' } }],
    tree: { from: 'solver feature recipe', read_by: 'IDRIS feature recipe (validated)', numbers: numbers || [] } };
  await I.tools.rebuildPart(true);
  const box = document.getElementById('treeSources');
  return box ? { text: (box.innerText || '').replace(/\s+/g, ' ').trim(),
    rows: [...box.querySelectorAll('tr[data-k]')].map((r) => ({ k: r.getAttribute('data-k'), prov: r.getAttribute('data-prov'),
      text: (r.innerText || '').replace(/\s+/g, ' ').trim() })) } : null;
}, opts);

console.log('\nA chat variant with a contract');
const withContract = await openWith({ contract: CONTRACT });
await check('the panel is there and not empty', () => {
  ok(withContract, 'no Sizes and their sources panel');
  ok(withContract.text.length > 20, 'the panel is empty: ' + withContract.text);
});
await check('it names tebal 3, tinggi 60 and lebar 40 as given', () => {
  for (const want of ['3 mm', '60 mm', '40 mm']) ok(withContract.text.includes(want), `the panel does not show ${want}: ` + withContract.text);
  ok(/dari brief|given in the brief/i.test(withContract.text), 'no row is labelled given: ' + withContract.text);
});
await check('Ø9 for M8 carries the standard that gives it', () => {
  const hole = withContract.rows.find((r) => /M8|ISO/.test(r.text));
  ok(hole, 'the M8 row is missing: ' + JSON.stringify(withContract.rows));
  ok(/9/.test(hole.text), 'the M8 row has no Ø9: ' + hole.text);
  ok(/standard: ISO 273/i.test(hole.text), 'the M8 row does not name ISO 273: ' + hole.text);
});
await check('a language row is not a size of the part', () => ok(!/in English/.test(withContract.text), 'the language row is shown as a size'));

console.log('\nA tree with its own numbers and no contract');
const withNumbers = await openWith({ numbers: [{ k: 'length_mm', value: 40, unit: 'mm', source: 'you' },
  { k: 'width_mm', value: 30, unit: 'mm', source: 'computed', method: 'from the brief' }] });
await check('the numbers are still shown with their own sources', () => {
  ok(withNumbers && /40/.test(withNumbers.text) && /30/.test(withNumbers.text), 'the numbers path broke: ' + JSON.stringify(withNumbers));
  ok(/dari kamu|you gave it/i.test(withNumbers.text), 'the "you" source is missing: ' + withNumbers.text);
});

console.log('\nA tree with neither');
const empty = await openWith({});
await check('the empty panel says why it is empty', () => {
  ok(empty, 'no panel at all');
  ok(/no numbers|tidak mengirim angka|nothing to label/i.test(empty.text), 'the panel is silent: ' + empty.text);
});
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
