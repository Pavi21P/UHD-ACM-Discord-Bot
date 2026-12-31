const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
let count = 0;
function check(file) {
  const source = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.json')) JSON.parse(source);
  else new vm.Script(source, { filename: file });
  count++;
}
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.js(on)?$/.test(file)) check(file);
  }
}
for (const file of ['index.js', 'deploy-commands.js']) check(path.join(root, file));
for (const dir of ['core', 'modules', 'scripts', 'test']) walk(path.join(root, dir));
const { loadModules, createRegistry } = require('../core/registry');
// Creating the registry also validates every module, command definition and name.
const { modules } = createRegistry(loadModules(), require('../core/settings'));
console.log(`Checked ${count} files; validated ${modules.length} modules and ${modules.flatMap(mod => mod.commands).length} slash commands.`);
