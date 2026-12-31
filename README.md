# ACMUHD Bot

A Discord bot for ACM at UHD. Features are grouped into modules that officers turn on, off and set up from inside Discord. The structure is inspired by [Red-DiscordBot](https://github.com/Cog-Creators/Red-DiscordBot); the code is our own.

## For officers

Start with these three commands. They need the Manage Server permission.

1. `/module list` shows every module and whether it is on.
2. `/settings logs` picks a private channel for server logs and moderation cases.
3. `/settings view` shows everything that is set.

| Module | Starts | Commands |
| --- | --- | --- |
| moderation | on | `/ban` `/tempban` `/unban` `/kick` `/mute` `/unmute` `/slowmode` `/cleanup` `/case` |
| warnings | on | `/warn` `/warnings` `/mywarnings` `/warnactions` |
| filter | on, with nothing blocked | `/filter` |
| logs | on | Set the channel with `/settings logs` |
| qotd | on | `/qotd`. Set the channel and time with `/settings qotd` |
| utility | on | `/say` `/userinfo` `/serverinfo` `/roleinfo` |
| fun | on | `/uni` `/img2gif`, and the tomato and truth nuke reactions |
| selfroles | off | `/selfroles` for officers, `/roles` for members |
| customcommands | off | `/customcommand`, plus every command you create |
| reports | off | `/report`. Set the channel with `/settings reports` |
| trivia | off | `/trivia` |

To narrow who can use a command, open Server Settings > Integrations and select the bot. The bot also checks the matching Discord permission itself, so that page cannot give someone more power than they have.

### Moderation

- Every action gets a case number. Look cases up with `/case view` or `/case list`, and correct a reason with `/case reason`.
- Durations look like `45m`, `2h`, `1h30m` or `3d`. A plain number means minutes. A mute can last up to 28 days and a temporary ban up to 365 days.
- `/ban` and `/tempban` work on people who already left. Paste their user ID.
- Nobody can act on themselves, the bot, the server owner, or someone with an equal or higher role. The server owner can act on anyone else.
- Temporary bans survive restarts. If the bot is offline when one ends, it unbans the person when it is back.
- `/cleanup` skips pinned messages, and Discord does not allow bulk deletion of messages older than two weeks.
- `/unmute` also removes the Muted role that early versions of this bot used.

### Warnings

- Each warning has points, 1 by default. `/warnactions set` chooses what happens as they add up, such as a one-hour timeout at 3 points. Nothing is automatic until you set it.
- If one warning passes several thresholds, only the highest one happens.
- Members can see their own warnings with `/mywarnings`, without the moderator's name. Moderators cannot remove their own.

### Filter

- `/filter add` blocks whole words or phrases, including in edits, link previews and forwarded messages.
- `/filter limits` can remove repeated messages and mass mentions. Both start off.
- Members with Manage Messages are never filtered.

### Question of the Day

- Members use `/qotd submit`. One question is posted each day, at 10:00 unless you change it.
- If posting fails, the question stays queued and is tried again every five minutes for an hour. After a restart within an hour of the posting time, the post still goes out. After a longer outage, that day is skipped.

### Say

- `/say message:Meeting tonight! in:#announcements image:<upload>` posts as the bot. `in` and `image` are optional. It needs Manage Messages.
- User mentions, @everyone and @here can ping; role mentions cannot. For @everyone and @here, both you and the bot need the Mention Everyone permission in that channel. For images, both need Attach Files.

### Other modules

- **Self roles:** roles with moderation permissions can never be offered, and are hidden if they gain such permissions later.
- **Custom commands:** up to 50 text replies, which appear in Discord's command menu. They never ping anyone.
- **Reports:** officers see who sent a report. Each member can send one a minute.
- **Trivia:** questions are in `modules/trivia/questions.json`. In each entry, the first answer is the correct one.

## Hosting on Wispbyte

1. Use a Node.js 24 server (the minimum is 22.12).
2. Upload the project without `node_modules` or `.npm-cache`. Packages must be installed on the host, with `npm ci --omit=dev`.
3. Set `DISCORD_TOKEN`, `CLIENT_ID` and `GUILD_ID` in the panel, or upload your private `.env` file. Panel values win. Never share the token.
4. In the [Discord Developer Portal](https://discord.com/developers/applications), turn on Server Members Intent and Message Content Intent.
5. Invite the bot with the `bot` and `applications.commands` scopes. Give it View Channels, Send Messages, Read Message History, Embed Links, Attach Files, Manage Messages, Kick Members, Ban Members and Moderate Members. Add Manage Roles for self roles and Manage Channels for slowmode. Put its role above the members and roles it manages.
6. Set the main file to `index.js` and start it. The bot registers its own commands.

### Upgrading from version 1

1. Stop the bot and download a backup of `commands/json-logs/warnings.json` and `data/qotdQueue.json` from the host.
2. Upload the new files. Leave those two files where they are, and do not replace them with copies from your computer.
3. Run `npm ci --omit=dev`, then start the bot. It copies the old warnings to `data/warnings.json` the first time.
4. Check `/warnings list` on someone you know has a warning. After that you can delete the old `commands` and `events` folders from the host.

What changed for users: `/avatar` is now part of `/userinfo`, `/clearwarnings` is `/warnings clear`, and `/warnings` is `/warnings list`. The heartbeat messages and web status page are gone, so `HEARTBEAT_CHANNEL_ID` and `PORT` do nothing.

### Settings on the host

| Variable | Purpose |
| --- | --- |
| DISCORD_TOKEN | Bot token, required |
| CLIENT_ID | Application ID, used only by `npm run deploy` |
| GUILD_ID | Your main server. Old warnings and questions with no server recorded belong to it |
| LEGACY_WARNINGS_GUILD_ID | Only if old warnings belong to a different server |
| QOTD_CHANNEL_ID | Used until an officer runs `/settings qotd` |
| QOTD_TIMEZONE | Defaults to America/Chicago |
| SHUTDOWN_NOTIFY_USER_ID | Who gets a DM when the bot shuts down (`OWNER_USER_ID` also works) |
| BOT_DATA_DIR | Where to keep data. Defaults to `data` |

### Backups

Everything the bot remembers is in the `data` folder. Back it up, never upload over it, and run only one copy of the bot at a time. If a file is damaged, the bot reports it and leaves the file alone rather than starting over.

## For developers

```
npm ci
npm run check
npm test
```

The tests use fake Discord objects and temporary folders. They never log in or send messages.

`core/` has storage, settings, permissions and the module loader. Each folder in `modules/` is one module, and its `index.js` exports:

```js
module.exports = {
  name: 'example',              // same as the folder name
  description: 'Shown in /module list.',
  enabledByDefault: false,
  commands: [{ data, permission, execute(interaction, ctx) {} }],
  events: [{ name: Events.MessageCreate, execute(message) {} }],
  // Optional:
  component(interaction, ctx) {},   // buttons and menus whose custom ID starts with "example:"
  start(client, ctx) {},            // runs once connected; returns a function that stops it
  setupHint(guild) {}               // what to do next, shown after /module enable
};
```

Add a folder and restart; there is nothing else to register. Commands and events run only in servers where the module is on. Save settings with `settings.set(guildId, 'example', { ... })`.

`npm run deploy` registers commands for `GUILD_ID` by hand. You should rarely need it.
