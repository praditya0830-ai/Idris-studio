/* 29 Dec 2026 retest ("Sketch: blocks"): Make Block / Insert / Update / Explode on sketch entity lists.
 * The P1a helper block is lifted out of index.html and run in Node. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const a0 = html.indexOf('/* ---- P1a:'), a1 = html.indexOf('/* ---- end P1a helpers */');
const H = new Function('L', html.slice(a0, a1) + '\nreturn { p1BlockMake, p1BlockPlace, p1BlockUpdate };')((en) => en);
let pass = 0, fail = 0; const t = (n, ok, d = '') => { if (ok) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + '  -> ' + d); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;
let k = 0; const nid = () => 'n' + (++k);
const ents = [{ id: 'a', t: 'line', a: [10, 10], b: [30, 10], c: 0 }, { id: 'b', t: 'circle', o: [20, 20], r: 5, c: 0 }, { id: 'z', t: 'line', a: [0, 0], b: [0, 50], c: 1 }];
const r = H.p1BlockMake(ents, ['a', 'b'], 'Slot', null, 'i1');
t('Make Block stores the picked entities relative to the centre of their box', r && r.def.base[0] === 20 && r.def.base[1] === 17.5 && near(r.def.ents[0].a[0], -10) && near(r.def.ents[0].a[1], -7.5), JSON.stringify(r && r.def));
t('the picked entities become instance 1; the others are untouched', r.ents[0].blk.i === 'i1' && r.ents[1].blk.n === 'Slot' && !r.ents[2].blk, JSON.stringify(r.ents));
const ins = H.p1BlockPlace(r.def, { x: 100, y: 0, ang: 90 }, 'i2', nid);
t('Insert places a copy rotated about the base point, then moved', near(ins[0].a[0], 107.5) && near(ins[0].a[1], -10) && near(ins[1].o[0], 97.5) && near(ins[1].o[1], 0) && ins[1].r === 5, JSON.stringify(ins));
t('inserted entities carry new ids and the instance tag', ins.every((e) => /^n/.test(e.id) && e.blk.i === 'i2'));
const defs = { Slot: { ...r.def, ents: r.def.ents.map((e) => e.t === 'circle' ? { ...e, r: 8 } : e) } }, insts = { i1: r.place, i2: { n: 'Slot', x: 100, y: 0, ang: 90 } };
const up = H.p1BlockUpdate([...r.ents, ...ins], defs, insts, nid);
t('Update re-places every instance from the edited definition (circle r 5 → 8 in both)', up.filter((e) => e.t === 'circle').length === 2 && up.filter((e) => e.t === 'circle').every((e) => e.r === 8), JSON.stringify(up.filter((e) => e.t === 'circle')));
t('Update keeps entities that are not in a block', up.some((e) => e.id === 'z'));
t('Update leaves the first instance where it was', up.some((e) => e.t === 'line' && e.blk && e.blk.i === 'i1' && near(e.a[0], 10) && near(e.a[1], 10)));
t('a block needs a name and a selection', !H.p1BlockMake(ents, [], 'X') && !H.p1BlockMake(ents, ['a'], ' '));
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
