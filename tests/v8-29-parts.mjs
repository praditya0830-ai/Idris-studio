// A V8 of 29 separate components: 45° banks, bores aimed at the crank axis (X axis, z = 0).
const S2 = Math.SQRT1_2;
const box = (L, W, H, x = 0, y = 0, z = 0, op = 'add', tx = 0, ty = 0) => ({ id: 'b' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'box', L, W, H, x, y, z, op, tx, ty } });
const cyl = (D, H, x = 0, y = 0, z = 0, op = 'add', tx = 0, ty = 0) => ({ id: 'c' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'cyl', D, H, x, y, z, op, tx, ty } });
const part = (name, features, material = 'cast iron') => ({ id: 'v8-' + name.replace(/\W+/g, '-').toLowerCase(), name, material, features });
export const BANK = { L: -45, R: 45 };                  // tilt about X: −45° → bank +Y, +45° → bank −Y
export const XS = { L: [-150, -50, 50, 150], R: [-130, -30, 70, 170] };   // bank stagger 20 mm
export const DECK = 200, BORE = 80.2, PIST = 80;
const along = (tx, s) => [0, -Math.sin(tx * Math.PI / 180) * s, Math.cos(tx * Math.PI / 180) * s];   // point s along a bank axis
export function v8Parts() {
  const block = part('Block', [
    box(420, 180, 120, 0, 0, -60),                               // crankcase
    box(420, 120, DECK, 0, 0, 0, 'add', BANK.L), box(420, 120, DECK, 0, 0, 0, 'add', BANK.R),   // the two banks, decks square to the bore axes
    box(400, 160, 100, 0, 0, -50, 'cut'),                         // crank space
    ...XS.L.map((x) => cyl(BORE, DECK + 20, x, 0, 0, 'cut', BANK.L)), ...XS.R.map((x) => cyl(BORE, DECK + 20, x, 0, 0, 'cut', BANK.R)),
  ]);
  const head = (b) => part('Head ' + b, [box(420, 120, 40, 0, 0, 0)], 'aluminium');
  const cover = (b) => part('Valve cover ' + b, [box(400, 100, 20, 0, 0, 0)], 'aluminium');
  const parts = [block,
    part('Oil pan', [box(420, 180, 40, 0, 0, 0)], 'steel'),
    part('Crankshaft', [cyl(40, 400, 0, 0, 0)], 'steel'),
    part('Pulley', [cyl(120, 20, 0, 0, 0)], 'steel'),
    part('Front cover', [box(10, 180, 120, 0, 0, 0)], 'aluminium'),
    head('L'), head('R'), cover('L'), cover('R'),
    part('Intake', [box(300, 60, 40, 0, 0, 0)], 'aluminium'),
    part('Exhaust L', [box(380, 30, 30, 0, 0, 0)], 'steel'), part('Exhaust R', [box(380, 30, 30, 0, 0, 0)], 'steel'),
    part('Distributor', [cyl(40, 60, 0, 0, 0)], 'aluminium'),
  ];
  for (const b of ['L', 'R']) XS[b].forEach((x, k) => parts.push(part(`Piston ${b}${k + 1}`, [cyl(PIST, 60, 0, 0, 0)], 'aluminium')));
  for (const b of ['L', 'R']) XS[b].forEach((x, k) => parts.push(part(`Rod ${b}${k + 1}`, [cyl(24, 100, 0, 0, 0)], 'steel')));
  return parts;
}
/* placements (t, rx, ry) for each part, by name */
export function v8Place(name) {
  const m = /^(Piston|Rod) ([LR])(\d)$/.exec(name);
  if (m) { const b = m[2], x = XS[b][+m[3] - 1], tx = BANK[b], s = m[1] === 'Piston' ? 130 : 30, p = along(tx, s); return { t: [x, p[1], p[2]], rx: tx }; }
  if (/^Head ([LR])$/.test(name)) { const tx = BANK[name.slice(-1)], p = along(tx, DECK); return { t: [0, p[1], p[2]], rx: tx }; }
  if (/^Valve cover ([LR])$/.test(name)) { const tx = BANK[name.slice(-1)], p = along(tx, DECK + 40); return { t: [0, p[1], p[2]], rx: tx }; }
  if (/^Exhaust ([LR])$/.test(name)) { const tx = BANK[name.slice(-1)], r = tx * Math.PI / 180, p = along(tx, 150), side = [0, Math.cos(r), Math.sin(r)], sg = name.endsWith('L') ? 1 : -1;
    return { t: [0, p[1] + sg * 75 * side[1], p[2] + sg * 75 * side[2]], rx: tx }; }
  return ({ Block: { t: [0, 0, 0] }, 'Oil pan': { t: [0, 0, -100] }, Crankshaft: { t: [-200, 0, 0], ry: 90 }, Pulley: { t: [210, 0, 0], ry: 90 },
    'Front cover': { t: [-215, 0, -60] }, Intake: { t: [0, 0, 240] }, Distributor: { t: [0, 0, 280] } })[name];
}
