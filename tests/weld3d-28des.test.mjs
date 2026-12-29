/* 100-design manual test (28 Dec 2026), item 3: weldments off the XY plane.
 *   * a frame sketched on XZ stands vertical: 4 members, 2 vertical in the cut list, steel only within ±w/2 of the plane;
 *   * a 3D sketch (x,y,z points) is a path in space: one member per segment, a vertical one marked so;
 *   * a gusset on the vertical frame sits in that frame's corner, the same steel as on XY;
 *   * end caps are square to their own member and only on open ends;
 *   * a sweep follows a 3D sketch.
 * (harness copied from p1d-weldments.test.mjs)
 *
 * Original header: P1d: welded frames from standard profiles.
 *
 * buildPart and the weldment table are lifted out of index.html and run against the real OpenCascade kernel:
 *   * a 500 x 300 frame of SHS 40x40x3 gives a cut list of 2 x 500 mm and 2 x 300 mm;
 *   * the mass of the cut pieces is the section area x length x 7.85 kg/dm3, and the part mass is the kernel solid;
 *   * trimming at shared corners shortens every member by half the profile at each end;
 *   * a round tube (EN 10219 CHS) and a channel (EN 10365 UPN) measure their own section area;
 *   * end caps add one plate per member end.
 *
 *   node tests/weld3d-28des.test.mjs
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
const pEnd = html.indexOf('/* ---- end P1a helpers */');
const wStart = html.indexOf('/* ---- P1d: welded frames');
const wEnd = html.indexOf('const FEAT = {');   /* as s17: the gusset and bead helpers sit before FEAT */
if ([bStart, bEnd, pStart, pEnd, wStart, wEnd].some((x) => x < 0)) throw new Error('helpers or buildPart not found');
const src = html.slice(pStart, pEnd) + '\n' + html.slice(wStart, wEnd) + '\n' + html.slice(bStart, bEnd);

const L = (en) => en;
const f = (n, d = 0) => Number(n).toFixed(d);
const oc = await ocmod({ locateFile: (f2) => new URL('../kernel/' + f2, import.meta.url).href });
R.setOC(oc);
const make = new Function('kernel', 'L', 'catClearance', 'state', 'f',
  `${src}\nreturn { buildPart, WELD_PROFILES, weldArea, weldCutList, weldMemberSolid, weldSectionSummary, weldMassNote, weldProfileOptions };`);
const { buildPart, WELD_PROFILES, weldArea, weldCutList, weldSectionSummary, weldMassNote, weldProfileOptions } = make(async () => R, L, async () => null, {}, f);

let pass = 0, fail = 0;
const t = (name, ok, detail = '') => { if (ok) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); } };
const near = (a, b, tol, what) => t(what, Math.abs(a - b) <= tol, `${a} != ${b} ±${tol}`);
const line = (id, ax, ay, bx, by) => ({ id, t: 'line', a: [ax, ay], b: [bx, by], c: 0 });
const frame = (w, h) => ({ id: 'fr', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0,
  ents: [line('b', 0, 0, w, 0), line('r', w, 0, w, h), line('t', w, h, 0, h), line('l', 0, h, 0, 0)], rels: [], dims: [] } });
const errsOf = (p) => p.features.filter((x) => x.err).map((x) => `${x.type}: ${x.err}`).join(' | ');


const bbOf = (s) => s.boundingBox.bounds;
const SHS = 'SHS 40x40x3', area = weldArea(WELD_PROFILES[SHS]);
const rectOn = (plane) => ({ id: 'fr', type: 'sketch', p: { prof: 'ents', plane, at: 'value', off: 0, u: 0, v: 0,
  ents: [line('b', 0, 0, 400, 0), line('r', 400, 0, 400, 300), line('t', 400, 300, 0, 300), line('l', 0, 300, 0, 0)], rels: [], dims: [] } });

/* 1. a vertical frame on XZ */
{
  const p = { features: [rectOn('XZ'), { id: 'm', type: 'member', p: { profile: SHS, trim: 'miter', op: 'add' } }] };
  const res = await buildPart(p);
  t('XZ frame builds without an error', !p.features[1].err, errsOf(p));
  const b = bbOf(res.body);
  near(b[1][0] - b[0][0], 440, 1e-6, 'XZ frame: 400 + 40 wide in X');
  near(b[1][2] - b[0][2], 340, 1e-6, 'XZ frame: 300 + 40 tall in Z (it stands up)');
  near(b[1][1] - b[0][1], 40, 1e-6, 'XZ frame: only the 40 mm section deep in Y');
  const cut = weldCutList(p.features);
  const vert = cut.filter((r) => r.ori === 'vertical').reduce((n, r) => n + r.qty, 0);
  t('cut list: 2 vertical pieces', vert === 2, JSON.stringify(cut.map((r) => [r.len, r.qty, r.ori])));
  t('the note says 2 vertical', /2 vertical/.test(p.features[1].note || ''), p.features[1].note);
  /* butt joints: the pieces add up exactly with no overlap → kernel volume = area × total cut length */
  const total = cut.reduce((n, r) => n + r.qty * r.len, 0);
  near(R.measureVolume(res.body), area * total, 1e-3, 'butt-jointed XZ frame volume = section × total cut length (no overlap, no gap)');
  const xy = { features: [rectOn('XY'), { id: 'm', type: 'member', p: { profile: SHS, trim: 'miter', op: 'add' } }] };
  const rx = await buildPart(xy);
  near(R.measureVolume(res.body), R.measureVolume(rx.body), 1e-3, 'the XZ frame is the XY frame stood up (same steel)');

  /* gusset in the corner of the vertical frame */
  const g = { features: [rectOn('XZ'), { id: 'm', type: 'member', p: { profile: SHS, trim: 'miter', op: 'add' } },
    { id: 'g', type: 'gusset', p: { sketch: 'fr', profile: SHS, lg: 60, lh: 60, t: 4, cx: 0, cy: 0, op: 'add' } }] };
  const rg = await buildPart(g);
  t('gusset on the XZ frame builds', !g.features[2].err, errsOf(g));
  const gx = { features: [rectOn('XY'), { id: 'm', type: 'member', p: { profile: SHS, trim: 'miter', op: 'add' } },
    { id: 'g', type: 'gusset', p: { sketch: 'fr', profile: SHS, lg: 60, lh: 60, t: 4, cx: 0, cy: 0, op: 'add' } }] };
  const rgx = await buildPart(gx);
  near(R.measureVolume(rg.body) - R.measureVolume(res.body), R.measureVolume(rgx.body) - R.measureVolume(rx.body), 1e-3, 'the gusset adds the same steel on XZ as on XY');
  const bg = bbOf(rg.body);
  const bgx = bbOf(rgx.body);
  near(bg[1][1] - bg[0][1], bgx[1][2] - bgx[0][2], 1e-6, 'the gusset sits on the frame face across Y exactly as on XY it sits on top across Z (40 + 4 mm)');
  near(bg[1][2] - bg[0][2], 340, 1e-6, 'and it stays inside the vertical frame height (it follows the XZ plane, not XY)');
}

/* 2. a 3D sketch */
{
  const path = { id: 'p3', type: 'sketch', p: { prof: '3d', pts3: '0,0,0; 400,0,0; 400,0,300; 400,300,300' } };
  const p = { features: [path, { id: 'm', type: 'member', p: { profile: SHS, trim: 'miter', op: 'add' } }] };
  const res = await buildPart(p);
  t('members along a 3D sketch build', !p.features[1].err, errsOf(p));
  const cut = weldCutList(p.features);
  t('3D path: 3 pieces, one vertical', cut.reduce((n, r) => n + r.qty, 0) === 3 && cut.filter((r) => r.ori === 'vertical').length === 1, JSON.stringify(cut.map((r) => [r.len, r.qty, r.ori])));
  const total = cut.reduce((n, r) => n + r.qty * r.len, 0);
  near(R.measureVolume(res.body), area * total, 1e-3, '3D path volume = section × total cut length (butt joints)');
  t('the note says "along the 3D sketch"', /along the 3D sketch/.test(p.features[1].note || ''), p.features[1].note);
  const c = { features: [path, { id: 'm', type: 'member', p: { profile: SHS, trim: 'none', op: 'add' } }, { id: 'c', type: 'endcap', p: { sketch: 'p3', profile: SHS, t: 3, op: 'add' } }] };
  const rc = await buildPart(c);
  t('end caps on the 3D path build', !c.features[2].err, errsOf(c));
  t('only the two open ends are capped (the two joints are not)', /2 end cap/.test(c.features[2].note || ''), c.features[2].note);
  const bc = bbOf(rc.body);
  /* intentional change, 29 Dec 2026 retest (Arya's queue: "End Cap gagal/mengubah massa"): the cap sits on the end face
     outside the member (it straddled the end before), so it reaches the full t = 3 mm past each open end */
  near(bc[0][0], -3, 1e-6, 'the first cap is square to its X member: it reaches t = 3 mm past the start in -X');
  near(bc[1][1], 303, 1e-6, 'the last cap is square to its Y member: it reaches t past the end in +Y');
  const sw = { features: [{ id: 'pr', type: 'sketch', p: { prof: 'circle', D: 10, plane: 'YZ', at: 'value', off: 0, u: 0, v: 0 } }, path, { id: 's', type: 'sweep', p: { profile: 'pr', path: 'p3', op: 'add' } }] };
  const rs = await buildPart(sw);
  t('a sweep follows the 3D sketch', !sw.features[2].err && rs.body && R.measureVolume(rs.body) > 0.9 * Math.PI * 25 * 1000, errsOf(sw) || String(rs.body && R.measureVolume(rs.body)));
  const pushed = { features: [path, { id: 'x', type: 'push', p: { dist: 5, op: 'add', both: 'one' } }] };
  await buildPart(pushed);
  t('a 3D sketch used as a profile is refused by name', /3D sketch is a path/.test(pushed.features[1].err || ''), pushed.features[1].err);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
