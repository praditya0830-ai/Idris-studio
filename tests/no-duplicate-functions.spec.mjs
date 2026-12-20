/* Bug sweep of 20 Dec 2026 (Tim solver): no two top-level functions in the Studio script share a name.
 * The Studio script is one function scope, so a second `function x()` silently replaces the first everywhere,
 * even above it. Twice this broke a working path with no error at load time:
 *   - bomRows (gearbox BOM reader) was replaced by the Auto Assembly bomRows(): every gearbox variant crashed in
 *     shopCard and the chat said "IDRIS AI is not available (HTTP 503)" with no AI involved (fixed in D0, #159);
 *   - asmRedesign(pt) (assembly parts list, "Design again") was replaced by the review gate's asmRedesign(a, pt):
 *     the button crashed on pt = undefined.
 * No browser: this reads index.html and fails on any repeated top-level function name. */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const names = [...src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map((m) => m[1]);
const seen = new Map();
names.forEach((n) => seen.set(n, (seen.get(n) || 0) + 1));
const dup = [...seen].filter(([, c]) => c > 1);
console.log(`  ${dup.length ? 'FAIL' : 'ok  '} ${names.length} top-level functions, ${dup.length} repeated name(s)${dup.length ? ': ' + dup.map(([n, c]) => `${n} ×${c}`).join(', ') : ''}`);
console.log(`\nno-duplicate-functions: ${dup.length ? 0 : 1}/1 passed`);
process.exit(dup.length ? 1 : 0);
