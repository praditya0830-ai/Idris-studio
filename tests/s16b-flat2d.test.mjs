/* node tests/s16b-flat2d.test.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../kernel/replicad.js';
import ocmod from '../kernel/replicad_single.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

const bStart = html.indexOf('async function buildPart(pArg)');
const bEnd = html.indexOf('\n/* triangles \u2192 binary STL');
const pStart = html.indexOf('/* ---- P1a:');
const pEnd = html.indexOf('/* ---- end P1c helpers */');
if ([bStart, bEnd, pStart, pEnd].some((x) => x < 0) || bEnd < bStart || pEnd < pStart) throw new Error('P1a/P1c helpers or buildPart not found');
const helpers = html.slice(pStart, pEnd);
const buildSrc = html.slice(bStart, bEnd);
const tapAt = html.indexOf('const TAP = {');
const tapSrc = html.slice(tapAt, html.indexOf('};', tapAt) + 2);
const pitchAt = html.indexOf('const M_PITCH = {');
const pitchSrc = html.slice(pitchAt, html.indexOf('};', pitchAt) + 2);
const fxAt = html.indexOf('function smFlatDxf(model) {');
const fxSrc = html.slice(fxAt, html.indexOf('\n}\n', fxAt) + 3);
if (fxAt < 0 || !fxSrc) throw new Error('smFlatDxf not found');
const kAt = html.indexOf('const K_DEFAULT = {');
const kSrc = html.slice(kAt, html.indexOf('};', kAt) + 2);

const L = (en) => en;
const f = (n, d = 0) => Number(n).toFixed(d);
const oc = await ocmod({ locateFile: (f2) => new URL('../kernel/' + f2, import.meta.url).href });
R.setOC(oc);

const make = new Function('kernel', 'L', 'catClearance', 'state', 'f',
  `${tapSrc}\n${pitchSrc}\n${kSrc}\n${fxSrc}\n${helpers}\n${buildSrc}\nreturn { buildPart, smFlatDxf, smFlat2D };`);
const { buildPart, smFlatDxf, smFlat2D } = make(async () => R, L, async () => null, {}, f);

let pass = 0, fail = 0;
const t = (name, ok, detail = '') => { if (ok) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); } };
const near = (a, b, tol, what) => t(what, Math.abs(a - b) <= tol, `${a} != ${b} (±${tol})`);
const feat = (type, p, id) => ({ type, p, id: id || type + Math.random().toString(36).slice(2) });
const base = (p) => feat('smbase', { L: 100, W: 60, t: 2, R: 2, material: 'steel', k: 0, ...p }, 'b1');
const vol = (res) => R.measureVolume(res.body);
const bb = (res) => res.body.boundingBox.bounds;
const BA90 = Math.PI / 2 * 2.88;

/* 22 Dec 2026, Tim solver: holes in an Edge Flange leg, and the flat of flanges on more than one edge.
 * Plate 100 x 60 x 2, R2, K 0.44 (steel table), BA90 = pi/2 * 2.88 = 4.523893 mm. Every value worked by hand:
 *   x+ leg 30 with 2 x Ø6.6 at 15 mm from the bend, pitch 30: holes at u = 15, 45; flat X = 100 + 4.523893 + 15 = 119.523893
 *     folded volume 16165.487 - 2 * pi * 3.3^2 * 2 = 16165.487 - 136.848 = 16028.639 mm3
 *   x+ leg 30 and y+ leg 20 (+1 x Ø5 at 10 mm on the y+ leg, u = 100 / 2 = 50):
 *     y+ flange quarter tube pi/4 * 12 * 100 = 942.478, leg 20 * 100 * 2 = 4000
 *     folded 12000 + 4165.487 + 4942.478 - pi * 2.5^2 * 2 (39.270) = 21068.695 mm3
 *     flat blank 134.523893 x 84.523893, area 6000 + 34.523893 * 60 + 24.523893 * 100 = 10523.823 mm2
 *     unfolded volume 2 * 10523.823 - 39.270 = 21008.376 mm3; the y+ hole lands at X = 100 - 50 = 50, Y = 60 + 4.523893 + 10 */
const legs = { hn: 2, hd: 6.6, hs: 15, hp: 30 };
{
  const p = { features: [base(), feat('smedge', { edge: 'x+', angle: '90', F: 30, ...legs }, 'e1')] };
  const res = await buildPart(p);
  t('x+ flange with leg holes builds', !p.features[1].err, p.features[1].err);
  near(vol(res), 16165.487 - 2 * Math.PI * 3.3 ** 2 * 2, 0.05, 'folded volume = 16165.487 − 2 × π·3.3²·2');
  const f2 = smFlat2D(res.sheet || { L: 100, W: 60, folds: [] });
  t('the flat knows the chain (one x+ flange)', f2 && f2.bends.length === 1, JSON.stringify(f2 && f2.bends.length));
  near(f2.legHoles[0].x, 100 + BA90 + 15, 1e-6, 'leg hole flat X = 100 + BA + 15');
  t('leg holes flat Y = 15 and 45 (centred, pitch 30)', Math.abs(f2.legHoles[0].y - 15) < 1e-9 && Math.abs(f2.legHoles[1].y - 45) < 1e-9, JSON.stringify(f2.legHoles));
  const dxf = smFlatDxf({ flat: res.sheet.flat, w: 60, t: 2, folds: res.sheet.folds, holes: f2.legHoles, holesLeft: 0, flat2d: f2 });
  const circles = (dxf.match(/CIRCLE\n8\nHOLES/g) || []).length;
  t('the flat DXF has the 2 leg holes', circles === 2, String(circles));
  t('the DXF hole sits at X 119.5239', dxf.includes('10\n119.5239\n20\n15\n40\n3.3'), dxf.slice(dxf.indexOf('CIRCLE') - 2, dxf.indexOf('CIRCLE') + 60));
}
{
  const p = { features: [base(), feat('smedge', { edge: 'x+', angle: '90', F: 30 }, 'e1'), feat('smedge', { edge: 'y+', angle: '90', F: 20, hn: 1, hd: 5, hs: 10 }, 'e2')] };
  const res = await buildPart(p);
  t('x+ and y+ flanges build', !p.features.some((x) => x.err), p.features.map((x) => x.err).join(' | '));
  near(vol(res), 12000 + 4165.487 + 942.478 + 4000 - Math.PI * 2.5 ** 2 * 2, 0.05, 'folded volume with the y+ leg hole = 21068.695');
  const f2 = smFlat2D(res.sheet);
  t('flat blank is 134.5239 × 84.5239 (each flange unfolds from its own edge)', f2 && Math.abs(f2.maxx - f2.minx - (100 + BA90 + 30)) < 1e-6 && Math.abs(f2.maxy - f2.miny - (60 + BA90 + 20)) < 1e-6, JSON.stringify(f2 && [f2.minx, f2.maxx, f2.miny, f2.maxy]));
  near(f2.area, 6000 + (BA90 + 30) * 60 + (BA90 + 20) * 100, 1e-6, 'flat area = 10523.823 mm²');
  t('the y+ leg hole lands at X 50, Y 60 + BA + 10', Math.abs(f2.legHoles[0].x - 50) < 1e-9 && Math.abs(f2.legHoles[0].y - (60 + BA90 + 10)) < 1e-9, JSON.stringify(f2.legHoles));
  t('outline is the L-shaped blank (6 corners)', f2.outline.length === 6, JSON.stringify(f2.outline));
  const p2 = { features: [...p.features.map((x) => ({ ...x, p: { ...x.p } })), feat('smunfold', { mode: 'unfold' }, 'u1')] };
  const un = await buildPart(p2);
  near(vol(un), 2 * (6000 + (BA90 + 30) * 60 + (BA90 + 20) * 100) - Math.PI * 2.5 ** 2 * 2, 0.05, 'unfolded volume = 2 × area − the leg hole');
  t('unfold note gives the blank size', /134\.52 × 84\.52/.test(p2.features[3].note || ''), p2.features[3].note);
}
{
  const p = { features: [base(), feat('smedge', { edge: 'x+', angle: '90', F: 30, hn: 1, hd: 6.6, hs: 2 }, 'e1')] };
  await buildPart(p).catch(() => null);
  t('a leg hole that does not fit in the leg is refused with the reason', /does not fit in a 30 mm leg/.test(p.features[1].err || ''), p.features[1].err);
}
{
  /* 22 Dec 2026: a hem is a 180° fold on the base plate's edge, so it unfolds from that edge like a flange:
     BA = π·(R + K·t) = π·2.88 = 9.047787, then its 10 mm return leg. With the x+ flange (4.523893 + 30):
     blank 134.523893 × (60 + 19.047787), area 6000 + 34.523893·60 + 19.047787·100 = 9976.212 mm² */
  const p = { features: [base(), feat('smedge', { edge: 'x+', angle: '90', F: 30 }, 'e1'), feat('hem', { edge: 'y-', F: 10 }, 'h1')] };
  const res = await buildPart(p).catch(() => null);
  const f2 = res && smFlat2D(res.sheet), BA180 = Math.PI * 2.88;
  t('a hem on another edge is laid out too (this changed on 22 Dec: it used to fall back to the strip)', !!f2, JSON.stringify(res && res.sheet && res.sheet.folds.map((x) => x.kind)));
  near(f2 ? f2.miny : NaN, -(BA180 + 10), 1e-6, 'the hem unfolds below the y- edge by BA180 + 10');
  near(f2 ? f2.area : NaN, 6000 + (BA90 + 30) * 60 + (BA180 + 10) * 100, 1e-6, 'blank area = 9976.212 mm²');
  const p2 = { features: [base(), feat('smedge', { edge: 'y-', angle: '90', F: 30 }, 'e1'), feat('hem', { edge: 'y-', F: 10 }, 'h1')] };
  const r2 = await buildPart(p2).catch(() => null);
  /* intentional change (28 Dec 2026, Arya's 100-design test: "hem damages the part"): a hem on an edge that already
     carries a flange is now refused with an error that names the flange, so no layout can claim that hem. */
  t('a flange and a hem on the same edge: the hem is refused and no layout claims it', /already carries/.test((p2.features[2] && p2.features[2].err) || '') && (!r2 || smFlat2D(r2.sheet) === null || !r2.sheet.folds.some((x) => x.kind === 'hem')), (p2.features[2] && p2.features[2].err) || 'no error');
}
{
  /* 22 Dec 2026: a Sketched Bend across the base unfolds in place. Plate 100 x 60 x 2, x+ flange 30 first, then a
     90° bend line at x = 40: BA 4.523893. Flat base 104.523893 long, bend lines at x 40 and 44.523893, the x+ flange
     moves out by the same BA: blank 139.047787 x 60 = 8342.867 mm². */
  const p = { features: [base(), feat('smedge', { edge: 'x+', angle: '90', F: 30 }, 'e1'), feat('smbend', { d: 40, angle: '90' }, 'sb')] };
  const res = await buildPart(p).catch((e) => ({ err: e }));
  t('a sketched bend after an x+ flange builds', res && !res.err && !p.features.some((x) => x.err), p.features.map((x) => x.err).join(' | '));
  const f2 = res && res.sheet && smFlat2D(res.sheet);
  t('the flat lays the sketched bend out', !!f2, JSON.stringify(res && res.sheet && res.sheet.folds.map((x) => x.kind)));
  if (f2) {
    near(f2.maxx, 100 + BA90 + BA90 + 30, 1e-6, 'blank length = 100 + BA (bend line) + BA + 30 (flange)');
    near(f2.area, (100 + 2 * BA90 + 30) * 60, 1e-6, 'blank area = 8342.867 mm²');
    const sb = f2.bends.find((b) => b.fd.kind === 'sketch');
    t('the bend lines sit at x 40 and 40 + BA', sb && Math.abs(sb.lines[0][0] - 40) < 1e-9 && Math.abs(sb.lines[1][0] - (40 + BA90)) < 1e-9, JSON.stringify(sb && sb.lines));
    const [hx] = f2.mapBase(70, 30);
    near(hx, 70 + BA90, 1e-9, 'a base hole at x 70, drilled before the bend, sits at 70 + BA in the flat');
    const [hx2] = f2.mapBase(20, 30);
    near(hx2, 20, 1e-9, 'a base hole before the bend line stays where it is');
  }
  const p2 = { features: [base(), feat('smedge', { edge: 'y+', angle: '90', F: 20 }, 'e1'), feat('smbend', { d: 40, angle: '90' }, 'sb')] };
  const r2 = await buildPart(p2).catch(() => null);
  t('a sketched bend across a y-edge flange: no 2D layout claimed', !r2 || !r2.sheet || smFlat2D(r2.sheet) === null, 'laid out');
}
{
  /* 22 Dec 2026: a jog's developed length follows the built jog. Plate 100 x 60 x 2, R2, K 0.44, jog at d = 40, rise
     h = 20: rho = 3, two quarter bends BA = π·2.88 = 9.047787, web from z 4 to 18 = 14, far plate from x 46 to 100.
     Flat = 40 + 9.047787 + 14 + 54 = 117.047787 (the old chain added BA only: 109.047787, 8 mm short).
     Kernel volume = 2 x 565.487 (bends) + (40 + 54) x 60 x 2 + 14 x 60 x 2 = 14090.973 mm³. */
  const JB = Math.PI * 2.88;
  const p = { features: [base(), feat('jog', { d: 40, h: 20 }, 'j1')] };
  const res = await buildPart(p).catch((e) => ({ err: e }));
  t('the jog builds', res && !res.err && !p.features.some((x) => x.err), p.features.map((x) => x.err).join(' | '));
  near(vol(res), 2 * Math.PI / 4 * 12 * 60 + 94 * 120 + 14 * 120, 0.05, 'jog volume = 14090.973 mm³ (kernel)');
  near(res.sheet.flat, 40 + JB + 14 + 54, 1e-6, 'developed length = 117.047787 (web included)');
  const f2 = smFlat2D(res.sheet);
  t('the flat lays the jog out', !!f2, JSON.stringify(res.sheet.folds));
  if (f2) {
    near(f2.maxx, 117.047787, 1e-5, 'blank length 117.0478');
    const jb = f2.bends.find((b) => b.fd.kind === 'jog');
    t('four BEND lines at 40, 44.5239, 58.5239, 63.0478', jb && jb.lines.length === 4 && [40, 40 + JB / 2, 40 + JB / 2 + 14, 40 + JB + 14].every((x, i) => Math.abs(jb.lines[i][0] - x) < 1e-6), JSON.stringify(jb && jb.lines.map((l) => l[0])));
    near(f2.mapBase(70, 30)[0], 70 + JB + 14 - 6, 1e-6, 'a hole at x 70 on the far plate sits at 70 + 17.047787 in the flat');
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
