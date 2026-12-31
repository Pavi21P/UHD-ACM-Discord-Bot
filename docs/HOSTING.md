# Hosting

## Wispbyte

1. Create a Node.js 24 server.
2. Upload the project without `node_modules` or `.npm-cache`, then install packages on the host with `npm ci --omit=dev`.
3. Set the variables below in the panel, or upload your `.env`. The panel wins if both are set.
4. Set the main file to `index.js` and start it.

Invite the bot with the `bot` and `applications.commands` scopes, and give it these permissions:

- View Channels, Send Messages, Read Message History, Embed Links, Attach Files
- Manage Messages, Kick Members, Ban Members, Timeout Members
- Manage Roles for self-assigned roles, and Manage Channels for slowmode

Put the bot's role above the members and roles it manages.

## Variables

| Variable | Purpose |
| --- | --- |
| `DISCORD_TOKEN` | Bot token. Required, and never share it |
| `CLIENT_ID` | Application ID, only used by `npm run deploy` |
| `GUILD_ID` | Your main server. Old warnings and questions with no server saved go here |
| `LEGACY_WARNINGS_GUILD_ID` | Only if the old warnings belong to a different server |
| `QOTD_CHANNEL_ID` | Used until someone runs `/settings qotd` |
| `QOTD_TIMEZONE` | Defaults to `America/Chicago` |
| `SHUTDOWN_NOTIFY_USER_ID` | Who gets a DM when the bot shuts down |
| `BOT_DATA_DIR` | Where to keep data. Defaults to `data` |

## Updating from version 1

1. Stop the bot and download `commands/json-logs/warnings.json` and `data/qotdQueue.json` as a backup.
2. Upload the new files. Leave those two where they are, and don't replace them with copies from your computer.
3. Run `npm ci --omit=dev` and start the bot. It copies the old warnings into `data/` the first time.
4. Run `/warnings list` on someone who had a warning. If it's there, you can delete the old `commands` and `events` folders.

`/avatar` is now part of `/userinfo`, `/clearwarnings` is `/warnings clear`, and `/warnings` is `/warnings list`. The heartbeat messages and web status page are gone, so `HEARTBEAT_CHANNEL_ID` and `PORT` do nothing.

## Backups

Copy the `data` folder. If one of its files gets damaged, the bot logs an error and leaves the file alone instead of starting over.

If the command menu ever looks wrong, restart the bot or run `npm run deploy`.
