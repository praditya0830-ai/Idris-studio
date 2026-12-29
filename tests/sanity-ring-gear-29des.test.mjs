/* 29 Dec 2026 retest: Ring Gear showed "gear_tip conflict 116/124". An internal gear's tip Ø is m*(z-2). */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const m = await import(path.join(root, "kernel", "sanity.mjs"));
const tip = (p, d) => m.sanityPost({ gear: { tip_diameter: d } }, { recipe: { steps: [{ id: 1, type: "gear", p }] } }).filter((r) => r.id === "sanity:gear_tip");
const a = tip({ kind: "internal", m: 2, z: 60 }, 116);
assert.equal(a[0].state, "pass"); assert.equal(a[0].limit, 116); assert.match(a[0].comparison, /m\*\(z-2\)/);
assert.equal(tip({ kind: "internal", m: 2, z: 60 }, 124)[0].state, "conflict");
const e = tip({ m: 2, z: 20 }, 44); assert.equal(e[0].state, "pass"); assert.equal(e[0].limit, 44);
console.log("sanity-ring-gear-29des ok");
