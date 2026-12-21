# weekboard

A planner for your week, quick with the keyboard and plain with the mouse. Tasks exist once, and the days, the board and your meeting notes are views onto them. Unfinished work carries over on its own, action items from a meeting become tasks as you type them, and the board shows what is blocked and by what.

![Today view](docs/today.png)

## Why

A to-do list in a document fails at the same places every week: you copy yesterday's leftovers into today by hand, meeting notes and tasks blur together, and a task has nowhere to keep a status or a note. Weekboard fixes that:

- **Days are views, not containers.** A task has a day. When the day passes without it being done, it rolls into today with a "carried over" counter, or waits in a triage tray if you prefer to decide yourself.
- **Today puts started work first.** In progress, then to do, then what waits on someone else; the inbox, meetings and the next days sit on the side.
- **Work and personal, apart.** Every task and note is work or personal. Show one, the other or both, and turn on screen sharing before a call: only work shows, everywhere, until you turn it off.
- **Descriptions that read well.** A task's description is markdown, with `- [ ]` steps you tick off and a counter on the card.
- **Meeting notes produce tasks.** In a note, a line starting with `!` is a decision and a line starting with `>` becomes a task, linked back to the meeting. Edit the line and the task follows.
- **Your daily, written for you.** `D` opens your stand-up full screen, work only: what you finished since your last working day, what is in progress or planned today, and what is blocked or waiting, on whom and for how long. Copy it as text to paste in a chat.
- **Retros that remember the sprint.** Press `R` anywhere to note a point for the next retro. A retro note shows you, and only you, the previous retro's actions and where they stand, your points (add one to the note in a click), what was blocked or waiting and for how long, what slipped twice or was dropped, and how much got done.
- **A board you can group any way.** By project, person, status or day, with dependency arrows, a "blockers only" filter, saved views and a full-screen present mode for stand-ups.
- **Built for the keyboard, fine without it.** `h j k l` move between cards by their position on screen, one key sets a status or moves a day, and a command palette covers the rest. Everything also works with the mouse, including drag and drop. Key hints stay hidden unless you turn them on in the account menu.
- **Shareable.** Share a note or a saved view with another account by email, or publish a read-only link that needs no account.
- **Look back.** History steps through past days one at a time, or sums up a week, a month or any range: what got done each day on a calendar heatmap, which projects and people it went to, what was dropped or left open.
- **Nothing is lost by accident.** Deleting archives. The archive is where you restore, or delete for good.

<table>
  <tr>
    <td><img src="docs/board.png" alt="Board grouped by project with dependency arrows"></td>
    <td><img src="docs/notes.png" alt="Meeting note with decisions and actions turned into tasks"></td>
  </tr>
</table>

## Self-hosting

You need Docker and nothing else.

```sh
git clone <this repository> weekboard && cd weekboard
cp .env.example .env        # set POSTGRES_PASSWORD and PUBLIC_URL
docker compose up -d --build
```

Open `PUBLIC_URL` (http://localhost:3000 by default) and create the first account. Migrations run when the container starts.

Put it behind a reverse proxy that terminates TLS for anything beyond your own machine. Session cookies are marked `Secure` when `PUBLIC_URL` starts with `https://`.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | — | Postgres connection string. Tested with Postgres 16 and 17 |
| `PUBLIC_URL` | `http://localhost:3000` | Where people reach the app. Used for cookies and the OIDC redirect |
| `PASSWORD_LOGIN` | `true` | Email and password accounts |
| `SIGNUP` | `true` | Whether anyone can create an account. Turn it off once your people are in |
| `OIDC_ISSUER` | — | Issuer URL of an OpenID Connect provider. Enables single sign-on |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | — | Credentials of a confidential client at that provider |
| `OIDC_DISPLAY_NAME` | `single sign-on` | Label of the sign-in button ("continue with …") |
| `PORT` | `3000` | Port the server listens on |
| `TIME_ZONE` | `UTC` | IANA zone, like `Europe/Paris`, that decides "today" for API tokens and the MCP server. The browser uses its own clock |

At least one sign-in method has to be on. Both can be on at the same time.

### Single sign-on

Any OpenID Connect provider works: Authentik, Keycloak, Zitadel, Authelia, Google, Microsoft Entra. Create a confidential client using the authorization code flow, with:

- redirect URI `<PUBLIC_URL>/auth/callback`
- scopes `openid profile email`

Weekboard uses PKCE, verifies the ID token against the provider's published keys, and creates the account on first sign-in. Accounts are keyed by the provider's subject, so a password account and an SSO account with the same email are separate.

### Backups

All state is in Postgres. `pg_dump` is enough:

```sh
docker compose exec postgres pg_dump -U weekboard weekboard > weekboard.sql
```

## Agents and scripts

Create a personal access token from the account menu (**api tokens**), or `:api tokens` in the command palette. The secret, `wbt_…`, is shown once. A token acts as you, with two uses:

- **The HTTP API**, with `Authorization: Bearer wbt_…`: the endpoints the web app calls, under `/api`. Tokens cannot create or revoke tokens; that takes a signed-in browser.
- **An MCP server** at `<PUBLIC_URL>/mcp` (Streamable HTTP), with the same header. An agent can list, plan, move, finish, archive and restore tasks, read and write meeting notes and retros, give your daily (`get_daily`), prepare a retro (`get_retro`) and note a point for it (`add_retro_point`), review a period, and read saved boards. Read tools are marked read-only.

```yaml
# for instance, in Hermes Agent's config.yaml
mcp_servers:
  weekboard:
    url: https://weekboard.example.com/mcp
    headers:
      Authorization: "Bearer ${WEEKBOARD_TOKEN}"
```

A token keeps working until you revoke it in the same dialog; the list shows when each one was last used. "Today" for an agent is the server's `TIME_ZONE`.

## Raycast

`apps/raycast` is a [Raycast](https://www.raycast.com) extension for macOS, installed from this repository:

```sh
pnpm install
pnpm -F weekboard-raycast dev    # first time on a Mac: registers the extension, then stop it with ctrl+c
pnpm raycast:install             # the production build; run it again after pulling changes
```

Raycast asks for your weekboard's URL and an API token (account menu, **api tokens**) the first time you run a command.

| Command | What |
|---|---|
| **Tasks** | Today, the inbox and what is coming up. Return finishes a task; the actions menu sets a status, plans a day, moves between work and personal, or archives, and the toast undoes it. The search field takes the web app's filters, and adds what you typed as a task with Command N |
| **Add Task** | One line, with the same tokens as the web app: `Release notes #launch ^fri` |
| **Note Retro Point** | A private point for your next retro |

Add Task and Note Retro Point also work as fallback commands: type the line in Raycast first, then pick the command. The extension does not know when the web app is in screen sharing mode; pick **Work** in the Tasks menu before a call.

## Keyboard

| Keys | Action |
|---|---|
| `j` `k` `h` `l` | move down, up, left, right between cards |
| `↵` or `o` | open the selected task |
| `x` | done / not done |
| `s` · `1`–`6` | cycle status · set todo, doing, blocked, waiting, done, dropped |
| `>` `<` | move to the next / previous day |
| `t` | plan for today |
| `A` | move to work / personal |
| `d d` | drop |
| `⌫` | archive (undo in the toast) |
| `c` · `C` | new task · new task on the selected task's day |
| `n` | new meeting note |
| `D` | your daily, full screen (`esc` to leave) |
| `R` | note a point for the next retro |
| `/` | filter: `#tag`, `@person`, `!status`, `~work`, or words |
| `a` | show all · work · personal |
| `P` | screen sharing: only work, locked until you turn it off |
| `:` or `⌘k` | command palette |
| `g t` `g b` `g h` `g n` `g a` | today, board, history, notes, archive |
| `[` `]` | previous / next day, week or month in history |
| `v` · `H` · `p` | board: cycle grouping · hide done · present |
| `?` | every shortcut |

When you type a task (`c`), tokens set its fields: `Write the release notes #launch @sam ^fri !doing ~work`, or use the buttons under the line. Days accept `^today`, `^tom`, a weekday, `^30/09`, `^2026-10-12` or `^+3`. In a meeting note the same tokens work on action lines, and weekdays are read relative to the meeting's date.

## Development

Requirements: Node 24, pnpm 9, Docker for Postgres.

```sh
pnpm install
pnpm dev:up                              # Postgres on localhost:5439
cp apps/api/.env.example apps/api/.env
pnpm dev                                 # API on :3210, web on :5199
pnpm seed                                # optional: a demo account with sample data
```

The repository is a pnpm workspace:

| Path | What |
|---|---|
| `packages/domain` | Schemas, the task and note parsers, and the HTTP API contract shared by server and client |
| `apps/api` | The server: [Effect](https://effect.website) `HttpApi` on Postgres, OIDC and password sessions. In production it also serves the built web app |
| `apps/web` | React, [shadcn/ui](https://ui.shadcn.com) primitives styled in place, TanStack Query over the typed Effect client |
| `apps/raycast` | The Raycast extension, over the same typed client with an API token |
| `e2e` | Playwright tests against the production build |

The client is derived from the same `HttpApi` definition the server implements, so a change to an endpoint is checked on both sides at compile time.

### Tests

```sh
pnpm typecheck
pnpm test          # parser unit tests, and API integration tests against a real Postgres
pnpm build
pnpm test:e2e      # Playwright, against the built app
```

API tests create and reset a `weekboard_test` database; end-to-end tests use `weekboard_e2e`. Override them with `TEST_DATABASE_URL` and `E2E_DATABASE_URL`. Locally, Playwright uses your installed Chrome; in CI it installs Chromium.

### Releasing

Push a `v*` tag. The release workflow builds the image and publishes it to the GitHub Container Registry of the repository owner.

Before a release that changes the screens, retake the README screenshots from a seeded demo account: `node e2e/screenshots.mjs <url of a running instance>`.

## License

Weekboard is free to use, modify and share for **noncommercial** purposes: personal projects and hobbies, study, research, and use by charities, schools and public institutions. The exact terms are the [PolyForm Noncommercial License 1.0.0](LICENSE).

The Raycast extension in `apps/raycast` is the exception: it is under the [MIT License](apps/raycast/LICENSE), as the Raycast Store requires, and so are the copies of `packages/domain` files that `pnpm -F weekboard-raycast export-store` puts in the published extension.

**Commercial use needs an agreement first.** That includes using it inside a company, selling it, offering it as a paid or hosted service, or bundling it in a commercial product. Open an issue on this repository to discuss terms.

Contributions are welcome under the conditions in [CONTRIBUTING.md](CONTRIBUTING.md).
