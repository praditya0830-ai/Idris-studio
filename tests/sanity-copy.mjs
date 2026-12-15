/* S3-1 of 15 Dec 2026: the Studio kernel copy of cad_worker/sanity.mjs is byte for byte the same module. */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = path.join(root, "kernel", "sanity.mjs");
const recorded = fs.readFileSync(path.join(root, "kernel", "sanity.sha256"), "utf8").trim();
const digest = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
assert.equal(recorded, digest, "kernel/sanity.sha256 does not match kernel/sanity.mjs");
const mod = await import(path.join(root, "kernel", "sanity.mjs"));
const rows = mod.sanityPre({ steps: [
  { id: 1, type: "sketch", p: { shape: "rect", w: 100, h: 60 } },
  { id: 2, type: "push", p: { depth: 10 } },
  { id: 3, type: "hole", p: { d: 200, at: [50, 30], thru: true } }] });
assert.ok(rows.some((r) => r.id === "sanity:feature_parent" && r.state === "conflict"));
const withCat = mod.sanityPre({ steps: [{ id: 1, type: "bearing", p: { name: "6209" } }] },
  { catalog: { bearings: { "6209": { d: 45, D: 85, B: 19, source: "SKF 6209 catalogue table" } } } });
assert.ok(withCat.some((r) => r.id === "sanity:catalog_bearing" && r.state === "cited" && r.measured === 85));
const noCat = mod.sanityPre({ steps: [{ id: 1, type: "hole", p: { d: 47, at: [50, 30], thru: true } }] },
  { brief: "bearing housing for bearing 6209" });
assert.ok(noCat.some((r) => r.id === "sanity:catalog_bearing" && r.state === "not_checked"));
assert.ok(noCat.some((r) => r.id === "sanity:bearing_bore" && r.state === "not_checked"));
console.log("sanity-copy ok");
