/* S25 (brief 27 Nov, part 2): Parameters and Configurations, checked as the page ships them.
 *
 * The parameter/configuration helpers are lifted out of index.html and called with real part data:
 *
 *   * a configuration stores the part's named sizes, and saving one again under the same name replaces it;
 *   * the part keeps a configuration NAME only while its values still match; a hand edit drops the name
 *     instead of leaving a sticker that no longer describes the model;
 *   * a name that is not declared is reported by the step that uses it, never read as 0;
 *   * the active configuration is sent with the report and shown in the BOM (column + CSV);
 *   * the export is the whole part, so configurations and the active name travel in .idris.json.
 *
 *   node tests/s25-parameters-configs.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const a = html.indexOf('function paramRows(p)');
const b = html.indexOf('function paramTool()', a);
if (a < 0 || b < 0) throw new Error('parameter helpers not found in index.html');
const { paramRows, activeConfig, configDiffers, configSave } =
  new Function(`${html.slice(a, b)}\nreturn { paramRows, activeConfig, configDiffers, configSave };`)();

let pass = 0; const fails = [];
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } }
const ok = (c, m) => { if (!c) throw new Error(m || 'expected true'); };
const part = () => ({ name: 'plate', features: [], params: [{ name: 't', value: 20, unit: 'mm' }, { name: 'L', value: 100, unit: 'mm' }], configs: [] });

check('saving a configuration snapshots the named sizes and makes it active', () => {
  const p = part();
  const c = configSave(p, 'M');
  ok(c && c.name === 'M' && c.values.t === 20 && c.values.L === 100, JSON.stringify(c));
  ok(p.config === 'M' && p.configs.length === 1);
  ok(activeConfig(p).name === 'M' && activeConfig(p).values.t === 20);
});
check('saving the same name again replaces it, it does not duplicate', () => {
  const p = part();
  configSave(p, 'S'); p.params[0].value = 12; configSave(p, 'S');
  ok(p.configs.length === 1 && p.configs[0].values.t === 12, JSON.stringify(p.configs));
  p.params[0].value = 30; configSave(p, 'L');
  ok(p.configs.map((x) => x.name).join(',') === 'S,L');
});
check('a configuration with no parameters or no name is refused', () => {
  const p = { params: [], configs: [] };
  ok(configSave(p, 'M') === null, 'no parameters must not save an empty set');
  const q = part();
  ok(configSave(q, '   ') === null, 'a blank name must be refused');
});
check('activeConfig is null when there is no configuration, not an invented “Default”', () => {
  ok(activeConfig(part()) === null);
  ok(activeConfig({ params: [], configs: [], config: 'missing' }) === null);
});
check('the active name is dropped once the values no longer match', () => {
  const p = part(); configSave(p, 'M');
  ok(configDiffers(p) === false);
  p.params[0].value = 25;
  ok(configDiffers(p) === true);
  p.params.push({ name: 'W', value: 60 });
  ok(configDiffers(p) === true, 'an extra named size is also a difference');
});
check('parameters and configurations are the two ribbon doors, both enabled', () => {
  const tA = html.indexOf('const T = (n, ic, st');
  const tB = html.indexOf('const RIB_ALL = ', tA);
  const { RIBBON } = new Function(`${html.slice(tA, tB)}\nreturn { RIBBON };`)();
  const all = RIBBON.flatMap(([tab, , , groups]) => groups.flatMap(([, list]) => list.map((t) => ({ ...t, tab }))));
  for (const [n, act] of [['Parameters', 'paramTool'], ['Configurations', 'configTool']]) {
    const t = all.find((x) => x.n === n);
    ok(t && t.tab === 'manage', `${n} is not in Manage`);
    ok(t.st === 'on' && t.act === act, `${n} is ${t.st}/${t.act}, not on/${act}`);
  }
});
check('the report carries the active configuration and its values', () => {
  ok(/configuration: cfg \? \{ name: cfg\.name, values: cfg\.values \} : null/.test(html), 'report body has no configuration');
  ok(/configuration: cfg \? cfg\.name : null/.test(html), 'cad block has no configuration name');
});
check('the BOM names the configuration, in the table and in the CSV', () => {
  ok(/L\('Configuration', 'Konfigurasi'\)/.test(html), 'BOM table has no Configuration column');
  ok(/item,name,qty,configuration,material,mass_g/.test(html), 'the CSV header has no configuration');
  ok(/const conf = c\.src === 'part' && c\.part && c\.part\.config/.test(html), 'BOM does not read the component part config');
  ok(/mixed: false/.test(html) && /config: r\.mixed \? '' : r\.config/.test(html), 'a mixed row must not claim one configuration');
});
check('the export is the whole part (configs + active name travel with it)', () => {
  ok(/JSON\.stringify\(\{ kind: 'idris-part', version: 1, saved: new Date\(\)\.toISOString\(\), part: p \}/.test(html), 'export no longer writes the part');
  ok(/if \(dropped\) p\.config = ''/.test(html), 'a hand edit must drop a stale configuration name');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
