# Commands

To limit who can use a command, go to Server Settings > Integrations and pick the bot. The bot still checks the Discord permission listed here, so that page can't give anyone extra power.

## Setup

Needs Manage Server.

| Command | What it does |
| --- | --- |
| `/module list`, `enable`, `disable` | Show modules or switch one on or off |
| `/settings view` | Show the current settings |
| `/settings logs` | Channel for logs and moderation cases |
| `/settings qotd` | Channel and time for the Question of the Day |
| `/settings reports` | Channel for private reports |

## Moderation

| Command | Permission |
| --- | --- |
| `/ban`, `/tempban`, `/unban` | Ban Members |
| `/kick` | Kick Members |
| `/mute`, `/unmute` | Timeout Members |
| `/case view`, `list`, `reason` | Timeout Members |
| `/cleanup` | Manage Messages |
| `/slowmode` | Manage Channels |

Durations look like `45m`, `2h`, `1h30m`, or `3d`. A plain number is minutes. Mutes go up to 28 days and temp-bans up to 365.

`/ban` and `/tempban` also work on people who already left if you paste their user ID. If the bot is offline when a temp-ban ends, it unbans them when it comes back.

You can't act on yourself, the bot, the server owner, or anyone with an equal or higher role. The owner can act on anyone else.

`/cleanup` leaves pinned messages alone. `/unmute` also removes the old Muted role from early versions of the bot.

## Warnings

| Command | Permission |
| --- | --- |
| `/warn` | Timeout Members |
| `/warnings list`, `remove`, `clear` | Timeout Members |
| `/warnactions set`, `remove`, `list` | Manage Server |
| `/mywarnings` | Everyone |

A warning is worth 1 point unless you set more. `/warnactions` picks what happens at a point total, such as a one-hour timeout at 3. If one warning jumps past several totals, only the highest one runs.

Admins can warn anyone, including other admins and the owner. Everyone else can only warn people below their own highest role. A warning that an admin gives or gets never leads to an automatic ban, and it won't time out or kick someone the admin doesn't outrank.

`/mywarnings` doesn't show who gave the warning. Moderators can't remove their own warnings.

## Filter

`/filter add`, `remove`, `list`, and `limits` need Manage Server.

Blocked words match whole words only, and edits, link previews, and forwarded messages are checked too. `limits` covers repeated messages and mass mentions. Anyone with Manage Messages is skipped.

## Question of the Day

Anyone can use `/qotd submit` and `/qotd list`. `/qotd delete` removes your own question, or any question if you have Manage Messages.

One question goes out each day, at 10:00 unless you change it. If a post fails, the bot retries every five minutes for up to an hour and keeps the question.

## Utility and fun

| Command | What it does |
| --- | --- |
| `/say` | Post as the bot, with an optional channel and image. Needs Manage Messages |
| `/userinfo`, `/roleinfo`, `/serverinfo` | Look something up. `/userinfo` includes the avatar |
| `/img2gif` | Turn an image into a GIF (up to 10 MB) |
| `/uni` | A picture of Uni |
| `/handshake` | A random anime handshake GIF. Add a user to ping you both |

`/say` can ping users, @everyone, and @here, but not roles. For @everyone and @here, you and the bot both need permission to mention everyone in that channel. For images, you both need Attach Files.

Three 🍅 reactions or five `:true:` reactions on a message get a reply.

## Community

| Module | Commands |
| --- | --- |
| selfroles | `/selfroles add`, `remove`, `list` for officers (Manage Roles), `/roles` for everyone |
| customcommands | `/customcommand set`, `remove`, `list` (Manage Server) |
| reports | `/report` |
| trivia | `/trivia start`, `stop`, `scores` |
| leaderboard | `/leaderboard` |

Two of these need setting up first. Pick a private officer channel with `/settings reports`, and choose the roles members can take with `/selfroles add`. Until then, `/report` tells people to message an officer and `/roles` says there is nothing to pick.

Roles with moderation permissions can't be self-assigned, and a role disappears from `/roles` if it gets one later. You can make up to 50 custom commands, and they never ping anyone. Officers can see who sent a report.

The leaderboard ranks people by words typed. It starts from zero when the bot first runs with it, skips bots, and saves only the totals, never the messages. It stops counting while the module is off.
