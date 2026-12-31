# Writing a module

Each folder in `modules/` is one module. Add a folder with an `index.js`, restart the bot, and it shows up in `/module list`.

~~~js
module.exports = {
  name: 'example',            // same as the folder name
  description: 'Shown in /module list.',
  enabledByDefault: false,
  commands: [{ data, permission, execute(interaction, ctx) {} }],
  events: [{ name: Events.MessageCreate, execute(message) {} }]
};
~~~

Commands and events only run in servers where the module is on.

These are optional:

- `component(interaction, ctx)` handles buttons and menus whose custom ID starts with `example:`
- `start(client, ctx)` runs once the bot is connected and returns a function that stops it
- `setupHint(guild)` returns what to do next, shown after `/module enable`
- `dynamicCommands(guildId)` returns extra commands for one server

Save settings with `settings.set(guildId, 'example', { ... })` and read them with `settings.get(guildId, 'example', defaults)`, both from `core/settings.js`.

Trivia questions are in `modules/trivia/questions.json`. The first answer in each list is the right one.
