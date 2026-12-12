<div align="center">

# colabterm

### Multiplayer Claude Code in your terminal.

Share one live `claude` session with everyone on your network.<br>
Each person stays in their own terminal. One person drives at a time. **F2** hands off.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A522.5-brightgreen.svg)](https://nodejs.org)
[![Homebrew](https://img.shields.io/badge/homebrew-avinashjindal7866%2Fcolabterm-orange.svg)](https://github.com/avinashjindal7866/homebrew-colabterm)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-ff69b4.svg)](https://github.com/avinashjindal7866/colabterm/pulls)

```bash
brew install avinashjindal7866/colabterm/colabterm
```

[Quick start](#quick-start) · [Features](#features) · [Keys](#in-session-keys) · [Install](docs/INSTALL.md) · [Security](#security)

</div>

---

## Why colabterm?

Pairing on an AI coding session usually means one person shares their screen and everyone else watches a blurry video feed, or pastes prompts into a chat. colabterm makes Claude Code multiplayer:

- **Real terminals, not video.** Every teammate gets an exact copy of the host's terminal in their own window: sharp text, real scrollback, no lag.
- **The actual Claude Code CLI.** Same tools, permissions, slash commands and habits. No new UI to learn.
- **Built for working together.** Driver handoff, a queue for drafted prompts, raised hands, approval alerts and co-author credit are all built in.

It works anywhere your machines can reach each other on the same network: at the office, at home, at a hackathon, in a classroom, or at a coworking space.

```
              ┌──────────────────────────── host machine ────────────────────────────┐
              │   claude  ◀──▶  colabterm host  (owns the session, runs all tools)  │
              └───────────────────────────────┬─────────────────────────────────────┘
                                              │  same network (Wi-Fi / Ethernet)
                     ┌────────────────────────┼────────────────────────┐
                     ▼                        ▼                        ▼
              colabterm join           colabterm join           colabterm join
               (driving ✍️)             (watching 👀)           (drafting a prompt 📝)
```

Only the **host** needs Claude Code installed. Teammates just need colabterm.

---

## Features

### Share the session

| | |
|---|---|
| **Live shared terminal** | Every joiner gets an exact copy of the host's terminal output. The window size follows whoever is driving. |
| **Driver handoff** | Press **F2** to take over now, or just start typing once the driver has been idle for about 2 seconds. No fighting over the keyboard. |
| **Status in the title bar** | Shows who's driving, who's online and who raised a hand, without drawing anything over Claude's screen. |
| **Owner controls** | Join codes, kick, viewer or contributor roles, and **F5** on the host copies the invite line to your clipboard. |
| **Reconnect** | Lost Wi-Fi? `colabterm sessions`, then `colabterm attach`, and you're back. |
| **netcheck** | One command tells you whether your network lets machines talk to each other. |

### Work as a team

| | |
|---|---|
| **Draft queue** · `Ctrl-] p` | Write your next prompt while someone else is typing. It stays private until you press **Enter**, then the host runs queued prompts in order whenever the driver goes idle. |
| **Raise hand** · `Ctrl-] r` | The driver sees *"Rahul, Priya want to type"* in the title bar. A polite queue with no chat pings. |
| **Approval alerts** | When Claude waits for **Allow / Yes / permission**, every window beeps and flashes and shows who triggered it, so nobody sits through a silent 5-minute stall. |
| **Who typed what** | `colabterm timeline` shows every submitted prompt and who sent it. |
| **Co-author credit** | `colabterm coauthors` prints `Co-authored-by:` git trailers for everyone who contributed, ready to paste into your commit. |
| **Catch-up** · `Ctrl-] c` | Joined late? You get the recent prompts and a screen excerpt in seconds. |
| **Replay** | `colabterm replay` prints the last ~10 minutes of scrollback from the host. |
| **Private-network lock** | `colabterm host --lan-only` turns away anyone not on a private network address. |

---

## Quick start

**1. Install** (macOS, Linux, or Windows via WSL)

```bash
brew install avinashjindal7866/colabterm/colabterm
```

Other options, including building from source, are in [docs/INSTALL.md](docs/INSTALL.md).

**2. Host a session** from your project folder

```bash
cd my-project
colabterm host
```

colabterm prints a join line such as `colabterm join 192.168.0.108:4545 --code 146882`. Send it to your teammates, then press **Enter** to open your own view.

**3. Join** from any machine on the same network

```bash
colabterm join 192.168.0.108:4545 --code 146882 --name Priya
```

That's it. Press **F2** to drive.

<details>
<summary><b>Can't connect?</b></summary>

<br>

```bash
colabterm netcheck                 # on the host
colabterm netcheck 192.168.0.108   # on the joining machine
```

If you see ✗, the network or a firewall is blocking traffic between machines. Common causes:

- **macOS firewall:** System Settings → Network → Firewall → Options… → allow incoming connections for `node`.
- **Guest or public Wi-Fi** often isolates devices from each other ("client isolation"). Try a different network or a phone hotspot.
- **Managed networks:** follow your organization's policy. Don't try to get around it.

</details>

<details>
<summary><b>More host options</b></summary>

<br>

```bash
colabterm host --lan-only          # only allow private network addresses
colabterm host --port 5000         # custom port (default 4545)
colabterm host -- --continue       # anything after -- is passed to claude
colabterm attach <session-id>      # reopen a session you hosted or joined
```

</details>

---

## In-session keys

| Key | Action |
|-----|--------|
| *just type* | Reaches Claude only if you're the **driver**. After ~2s of driver idle, you take over automatically. |
| **F2** | Drive now |
| **F3** | Who's online |
| **F5** | Copy the join command (host) |
| **F4** | Leave (the host leaving ends the session) |
| **F1** | Shortcut help |
| **Ctrl-] p** | Draft queue |
| **Ctrl-] r** | Raise hand |
| **Ctrl-] c** | Catch-up |

> On laptops where F-keys need **Fn**, use **Fn+F2** and so on. The older `Ctrl-]` shortcuts (`d` `w` `q` `i`) still work.

---

## Owner commands

Run these in a second terminal on the host:

```bash
colabterm invite                  # print the join command
colabterm who                     # who's connected
colabterm code [--new]            # show or rotate the join code
colabterm kick <name>
colabterm role <name> viewer      # or: contributor

colabterm timeline                # who typed what
colabterm coauthors               # Co-authored-by: trailers
colabterm catchup                 # summary for late joiners
colabterm replay                  # ~10 min of scrollback
```

---

## Security

colabterm is built for **trusted local networks**, such as your team's Wi-Fi, your home network or a hackathon LAN.

- Traffic is **not encrypted** (no TLS). Never expose the port to the public internet.
- Joining needs a 6-digit code, which the owner can rotate at any time (`colabterm code --new`).
- The **driver** has full Claude Code power on the **host**: files, tools and approval prompts. Give contributor access only to people you trust, and make everyone else a viewer.
- All file changes happen on the host machine.

---

## How it works

The host runs `claude` inside a pseudo-terminal (`node-pty`) and keeps a headless copy of the screen (`@xterm/headless`). Joiners connect over WebSocket: each one first gets a snapshot of the current screen, then the live output as it happens. Keystrokes from the current driver go straight to Claude; everyone else's keys are held back or queued. Built with TypeScript, Fastify and `ws`.

---

## Development

```bash
git clone https://github.com/avinashjindal7866/colabterm.git
cd colabterm && npm install && npm link

npm run typecheck
npm test
COLABTERM_CMD=/bin/bash colabterm host   # try it with a plain shell instead of claude
```

Design notes (from back when it was called "gostty") are in [`docs/superpowers/`](docs/superpowers/).

## Contributing

Issues, ideas and PRs are very welcome. Open one on [GitHub](https://github.com/avinashjindal7866/colabterm/issues). If colabterm helps your team, a ⭐ helps others find it.

## License

[MIT](LICENSE) © [Avinash Jindal](https://github.com/avinashjindal7866)

<sub>colabterm is an independent open-source project and is not affiliated with or endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic.</sub>
