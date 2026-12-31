const fs = require('node:fs');
const path = require('node:path');
const { InteractionContextType } = require('discord.js');
const { root } = require('./paths');

function loadModules(folder = path.join(root, 'modules')) {
  return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory())
    .map(entry => require(path.join(folder, entry.name)))
    // Core first, then alphabetical.
    .sort((a, b) => Boolean(b.required) - Boolean(a.required) || a.name.localeCompare(b.name));
}

function prepare(command) {
  command.data.setContexts(InteractionContextType.Guild);
  if (command.permission) command.data.setDefaultMemberPermissions(command.permission);
  return command;
}

function createRegistry(modules, settings) {
  const byName = new Map();
  const commands = new Map();
  for (const mod of modules) {
    if (!/^[a-z]+$/.test(mod.name || '') || !mod.description || typeof mod.enabledByDefault !== 'boolean') throw new Error(`Invalid module: ${mod.name}`);
    if (byName.has(mod.name)) throw new Error(`Duplicate module: ${mod.name}`);
    byName.set(mod.name, mod);
    for (const command of mod.commands) {
      if (!command.data || typeof command.execute !== 'function') throw new Error(`Invalid command in module ${mod.name}`);
      prepare(command).data.toJSON();
      if (commands.has(command.data.name)) throw new Error(`Duplicate command name: ${command.data.name}`);
      commands.set(command.data.name, { command, module: mod });
    }
  }
  function isEnabled(guildId, name) {
    const mod = byName.get(name);
    return Boolean(mod) && (mod.required || (settings.get(guildId, 'modules')[name] ?? mod.enabledByDefault));
  }
  // Discord rejects the whole list if a name repeats, which could happen when an update adds a command.
  const dynamic = (mod, guildId) => (mod.dynamicCommands?.(guildId) ?? []).filter(command => !commands.has(command.data.name)).map(prepare);
  return {
    modules,
    isEnabled,
    module: name => byName.get(name),
    isBuiltIn: commandName => commands.has(commandName),
    setEnabled(guildId, name, enabled) {
      const mod = byName.get(name);
      if (!mod) throw new Error(`No module called ${name}`);
      if (mod.required && !enabled) throw new Error(`${name} cannot be turned off`);
      settings.set(guildId, 'modules', { [name]: enabled });
    },
    /** Returns { command, module }, or null when the server has no such command. */
    find(guildId, commandName) {
      if (commands.has(commandName)) return commands.get(commandName);
      for (const mod of modules) {
        const command = dynamic(mod, guildId).find(c => c.data.name === commandName);
        if (command) return { command, module: mod };
      }
      return null;
    },
    commandsFor(guildId) {
      return modules.filter(mod => isEnabled(guildId, mod.name))
        .flatMap(mod => [...mod.commands, ...dynamic(mod, guildId)]).map(command => command.data.toJSON());
    }
  };
}
module.exports = { loadModules, createRegistry };
