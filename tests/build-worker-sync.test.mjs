/* 30 Dec 2026: kernel/build-worker.mjs (the second kernel's buildPart) must be the page's own code. No parser needed:
 * every copied chunk (/*@src*\/ … /*@end*\/) must appear verbatim in index.html, and buildPart itself must be there
 * unchanged. A change to buildPart or a helper without `node tools/gen-build-worker.mjs` fails here. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8'), gen = readFileSync(root + 'kernel/build-worker.mjs', 'utf8');
const chunks = [...gen.matchAll(/\/\*@src\*\/([\s\S]*?)\/\*@end\*\//g)].map((m) => m[1]);
assert.ok(chunks.length > 100, 'too few chunks: ' + chunks.length);
const stale = chunks.filter((c) => !html.includes(c.startsWith('class') ? c.slice(5) : c));
assert.equal(stale.length, 0, 'out of date (run node tools/gen-build-worker.mjs): ' + stale.slice(0, 3).map((c) => c.slice(0, 80)).join(' | '));
const bp = html.slice(html.indexOf('async function buildPart(pArg)'), html.indexOf('\n/* triangles \u2192 binary STL'));
assert.ok(gen.includes(bp.trimEnd().slice(0, 4000)), 'buildPart in the worker module differs from index.html');
console.log(`build-worker-sync ok (${chunks.length} chunks)`);
