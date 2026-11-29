/* S26: the part report is made in the browser, from the kernel's own numbers, and it downloads.
 *
 * The builder is lifted out of index.html and run here:
 *   * a Ø20 × 12 cylinder reports its kernel volume, 3769.91 mm³ (π × 10² × 12), with the kernel named as the source;
 *   * mass carries the density and the density's source;
 *   * checks keep their status and detail;
 *   * a fresh FEA result names its endpoint, its duration and its age; an out-of-date one is labelled as a record only;
 *   * a name with HTML in it is escaped, not injected;
 *   * no measurement says so instead of printing a blank table.
 *
 *   node tests/s26-part-report.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const a = html.indexOf('/* REPORT-BUILD start');
const b = html.indexOf('/* REPORT-BUILD end */');
if (a < 0 || b < 0) throw new Error('report builder not found in index.html');
const src = html.slice(a, b) + '\nreturn { reportHTML, repEsc, repNum };';
const { reportHTML } = new Function(src + '\n//# sourceURL=s26.js')();

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

/* Ø20 × 12 cylinder: the number the kernel measures for that geometry */
const vol = Math.PI * 10 * 10 * 12;
const base = () => ({
  title: 'Pin Ø20 × 12',
  date: '2026-11-29',
  material: { name: 'Aluminium 6061-T6', density_kg_m3: 2700, density_source: 'ASM Handbook Vol. 2' },
  measurements: { x: 20, y: 20, z: 12, volume_mm3: vol, mass_g: vol / 1000 * 2.7, valid: true, source: 'OpenCascade kernel in the browser' },
  checks: [['ok', 'Valid solid', 'Closed, valid B-rep (OpenCascade check).'], ['warn', 'Wall for printing', '1.8 mm (minimum 1.2 mm)']],
  part_check: { state: 'fresh', sf: 2.35, p995: 110.4, dmax: 0.214, df: 2, supports: 1, loads: 2, at: Date.now() - 240000, secs: 4.2, src: 'POST /part-check', age: '4 min' },
  not_checked: ['Fatigue (no load spectrum given)'],
});

check('the kernel volume of the cylinder is in the report, to 2 decimals', () => {
  const h = reportHTML(base());
  ok(h.includes('3769.91 mm³'), 'volume 3769.91 mm³ missing');
  ok(h.includes('20.00 × 20.00 × 12.00 mm'), 'size missing');
});

check('every measurement names the kernel as its source', () => {
  ok(reportHTML(base()).includes('OpenCascade kernel in the browser'), 'kernel source missing');
});

check('mass carries the density and where the density came from', () => {
  const h = reportHTML(base());
  ok(h.includes('10.18 g'), 'mass missing');
  ok(h.includes('2700 kg/m³') && h.includes('ASM Handbook Vol. 2'), 'density or its source missing');
});

check('checks keep their status word and their detail', () => {
  const h = reportHTML(base());
  ok(h.includes('Valid solid') && h.includes('pass'), 'passing check missing');
  ok(h.includes('Wall for printing') && h.includes('note'), 'note check missing');
  ok(h.includes('Closed, valid B-rep'), 'check detail missing');
});

check('a fresh FEA result names the endpoint, the duration and the age', () => {
  const h = reportHTML(base());
  ok(h.includes('POST /part-check'), 'endpoint missing');
  ok(h.includes('2.35 vs design factor 2.0'), 'safety factor missing');
  ok(h.includes('4.2 s') && h.includes('4 min ago'), 'duration or age missing');
  ok(h.includes('110.4 MPa'), 'p99.5 missing');
});

check('an out-of-date result is printed as a record only, and says why', () => {
  const b = base();
  b.part_check = { state: 'stale', reason: 'geometry', sf: 1.8, p995: 130, dmax: 0.3, at: Date.now(), age: '9 min' };
  const h = reportHTML(b);
  ok(h.includes('out of date'), 'no stale heading');
  ok(h.includes('The part changed after it ran'), 'no reason');
  ok(h.includes('1.80') && h.includes('130.0 MPa'), 'the old numbers should still be on record');
  ok(!h.includes('vs design factor'), 'a stale result must not be presented as a pass');
});

check('not checked is listed, not left to the reader to assume', () => {
  ok(reportHTML(base()).includes('Fatigue (no load spectrum given)'), 'not_checked missing');
});

check('a name with HTML in it is escaped, not injected', () => {
  const b = base(); b.title = 'Pin <script>alert(1)</script>';
  const h = reportHTML(b);
  ok(!h.includes('<script>alert(1)</script>'), 'raw script survived');
  ok(h.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'escaped name missing');
});

check('no measurement says so instead of printing a blank table', () => {
  const b = base(); b.measurements = null;
  ok(reportHTML(b).includes('No kernel measurement was available'), 'missing the empty case');
});

check('the part Report button is enabled by a part alone, and downloads a file', () => {
  ok(/\$\('#cRep'\)\.disabled = b \|\| !\(state\.variants\.length \|\| state\.part\)/.test(html), 'Report stays disabled without a gearbox study');
  ok(/if \(state\.part\) return partReport\(state\.part\)/.test(html), 'the Report button does not route to the part report');
  ok(/downloadHTML\(html, name\)/.test(html) && /download: name/.test(html), 'no download');
});

check('the report is built locally from the kernel numbers, not replaced by a server page', () => {
  const i = html.indexOf('async function partReport(');
  const fn = html.slice(i, i + 4200);
  ok(/const html = reportHTML\(body\)/.test(fn), 'no local report');
  ok(!/apiJSON\('\/report\/part'/.test(fn), 'the server report still replaces the local numbers');
  ok(!/window\.open\('', '_blank'\)/.test(fn), 'the report still depends on a popup window');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
