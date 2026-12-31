<p align="center">
  <img src="assets/acmuhd-bot-banner.svg" alt="ACMUHD Bot" width="640">
</p>

ACMUHD Bot is the Discord bot for the ACM chapter at the University of Houston-Downtown. It handles moderation, server logs, and the Question of the Day, and it replies when a message gets enough tomatoes.

Every feature is a module. Officers turn modules on or off and change their settings in Discord, so nobody has to touch the code to run the server.

## Features

- Ban, temp-ban, kick, mute, and clean up messages, with a numbered case for each action
- Warnings with points, and automatic timeouts, kicks, or bans if you want them
- Word filter, with limits on repeated messages and mass mentions
- Logs for joins, leaves, edits, deletions, and channel or role changes
- Question of the Day from questions members submit
- Self-assigned roles, custom commands, private reports, and CS trivia
- A leaderboard of who types the most
- `/say`, `/img2gif`, `/handshake`, and pictures of Uni

## Getting started

You need Node.js 22.12 or newer and a [Discord application](https://discord.com/developers/applications) with **Server Members Intent** and **Message Content Intent** turned on.

~~~sh
npm ci
cp .env.example .env
~~~

Fill in `.env`, then start the bot:

~~~sh
npm start
~~~

It adds its own slash commands. In your server, run `/settings logs` to pick a log channel and `/settings reports` to pick a private channel for reports. Everything starts on; `/module disable` turns off what you don't want.

Hosting it on Wispbyte or updating from an older version? See [hosting](docs/HOSTING.md).

## Commands

~~~text
/module disable name:fun
/trivia start questions:5
/tempban target:@user duration:3d reason:spam
/warn target:@user points:2 reason:spam
/filter add words:some phrase, another one
/qotd submit question:Tabs or spaces?
/say message:Meeting tonight! in:#announcements
~~~

The full list is in [commands](docs/COMMANDS.md).

## Good to know

- Warnings never punish anyone on their own until an officer sets that up with `/warnactions`.
- Everything the bot remembers is in `data/`. Back it up, and only run one copy of the bot at a time.
- Discord won't bulk-delete messages older than two weeks, so `/cleanup` can't either.
- More docs: [commands](docs/COMMANDS.md) · [hosting](docs/HOSTING.md) · [writing a module](docs/MODULES.md)

## Development

~~~sh
npm run check
npm test
~~~

The tests use fake Discord objects, so they never log in or send anything.
