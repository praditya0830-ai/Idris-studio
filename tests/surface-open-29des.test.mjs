/* 29 Dec 2026 retest ("Surface: thicken rapuh"): an open chain (an L, an arc) is the usual profile of an Extruded or
 * Revolved Surface and was refused as "no closed loop"; Thicken then offsets the sheet. A Revolved Surface of 180°
 * came out as a full turn (the kernel binding took the full-turn overload). Hand values:
 *   open L 40 + 30, pushed 50, t 2 (inside the corner): 70*2*50 - 2*2*50 = 6800 mm3
 *   open arc chord 40 sagitta 15 (R 20.833, 2.574 rad), pushed 50, t 2 outward: (22.833^2 - 20.833^2)/2 * 2.574 * 50
 *   revolved 180° = half the 360° area
 */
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

const L = (en) => en;
const f = (n, d = 0) => Number(n).toFixed(d);
const oc = await ocmod({ locateFile: (f2) => new URL('../kernel/' + f2, import.meta.url).href });
R.setOC(oc);

const make = new Function('kernel', 'L', 'catClearance', 'state', 'f',
  `${tapSrc}\n${pitchSrc}\n${helpers}\n${buildSrc}\nreturn { buildPart, p1Drawing, p1PathDrawing };`);
const { buildPart } = make(async () => R, L, async () => null, {}, f);

let pass = 0, fail = 0;
const t = (name, ok, detail = '') => { if (ok) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); } };
const near = (a, b, tol, what) => t(what, Math.abs(a - b) <= tol, `${a} != ${b} (±${tol})`);
const feat = (type, p, id) => ({ type, p, id: id || type + Math.random().toString(36).slice(2) });
const sketch = (p, id) => feat('sketch', { prof: 'rect', W: 20, Hh: 10, plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ...p }, id);
const ln = (id, a, b) => ({ id, t: 'line', a, b });
const arc = (id, s, e, m) => ({ id, t: 'arc', s, e, m });
const ents = (E, id, plane = 'XY') => feat('sketch', { prof: 'ents', plane, at: 'value', off: 0, u: 0, v: 0, ents: E, rels: [], dims: [] }, id);
const run = async (fs) => { const res = await buildPart({ features: fs }); return { res, errs: fs.filter((x) => x.err).map((x) => x.type + ': ' + x.err) }; };
{ const fs = [ents([ln('a', [0, 0], [40, 0]), ln('b', [40, 0], [40, 30])], 's'), feat('surfext', { sketch: 's', len: 50 }, 'x'), feat('surfthick', { t: 2 }, 'th')];
  const { res, errs } = await run(fs); t('open L extrudes to a surface and thickens', !errs.length && res.body, errs.join(' | '));
  near(fs[1].surf.area, 3500, 0.01, 'open L surface area = 70 x 50'); near(R.measureVolume(res.body), 6800, 0.5, 'open L wall 2 mm = 6800 mm3'); }
{ const fs = [ents([arc('a', [0, 0], [40, 0], [20, 15])], 's'), feat('surfext', { sketch: 's', len: 50 }, 'x'), feat('surfthick', { t: 2 }, 'th')];
  const { res, errs } = await run(fs); const Rr = (20 * 20 + 15 * 15) / 30, th = 2 * Math.asin(20 / Rr);
  t('open arc extrudes and thickens', !errs.length && res.body, errs.join(' | '));
  near(R.measureVolume(res.body), ((Rr + 2) ** 2 - Rr ** 2) / 2 * th * 50, 1, 'open arc wall 2 mm = annular sector x 50'); }
{ const mk = (angle) => [ents([arc('a', [10, 0], [10, 40], [25, 20])], 's', 'XZ'), feat('surfrev', { sketch: 's', angle, axis: 'Z' }, 'x'), feat('surfthick', { t: 2 }, 'th')];
  const a = mk(360), b = mk(180), ra = await run(a), rb = await run(b);
  t('open arc revolves and thickens (360° and 180°)', !ra.errs.length && !rb.errs.length && ra.res.body && rb.res.body, [...ra.errs, ...rb.errs].join(' | '));
  near(b[1].surf.area, a[1].surf.area / 2, 0.01, 'a 180° revolved surface has half the 360° area');
  near(R.measureVolume(rb.res.body), R.measureVolume(ra.res.body) / 2, 0.5, 'a 180° wall has half the 360° volume'); }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
