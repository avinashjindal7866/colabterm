# colabterm

**Open source** — free for anyone to use, modify, and share under the [MIT License](LICENSE).

Share one live **`claude`** (Claude Code) terminal with your team over the office LAN. One person runs `colabterm host`; teammates run `colabterm join` and see the same real CLI screen in their own terminal. One **driver** types at a time; anyone can take over with **F2** (function keys — no awkward Ctrl-] chords).

| | |
|---|---|
| **Repository** | https://github.com/avinashjindal7866/colabterm |
| **License** | [MIT](LICENSE) — use commercially or personally, no permission needed |
| **Requires** | Node.js 22.5+ (included via Homebrew); only the **host** needs [Claude Code](https://docs.anthropic.com/en/docs/claude-code) |

## Install

### Homebrew (macOS, Linux, Windows)

```bash
brew install avinashjindal7866/colabterm/colabterm
```

First time, Homebrew may ask you to trust the tap:

```bash
brew tap avinashjindal7866/colabterm
brew trust avinashjindal7866/colabterm
brew install colabterm
```

Tap repo: [homebrew-colabterm](https://github.com/avinashjindal7866/homebrew-colabterm). Works on **macOS**, **Linux** ([Homebrew on Linux](https://docs.brew.sh/Homebrew-on-Linux)), and **Windows** ([Homebrew on Windows](https://docs.brew.sh/Homebrew-on-Windows)). Details: [**docs/INSTALL.md**](docs/INSTALL.md).

### From source (any OS with Node 22.5+)

```bash
git clone https://github.com/avinashjindal7866/colabterm.git
cd colabterm && npm install && npm link
```

## Why colabterm

- Your team already works in the real `claude` CLI — not a custom chat UI.
- Screen sharing is laggy and only one person can type.
- colabterm streams the host’s Claude Code session to every teammate’s terminal, with a clear handoff for who is typing.

Only the host machine needs Claude Code logged in.

### Check the network

```bash
colabterm netcheck                 # on the host
colabterm netcheck 192.168.0.108   # on a teammate’s machine (host IP)
```

If you see ✗, office Wi‑Fi or the host firewall may be blocking laptop-to-laptop traffic. On macOS, if `colabterm host` warns about the firewall: **System Settings → Network → Firewall → Options… → node → Allow incoming connections**. Respect your company’s network policy.

### Host a session

```bash
cd my-project
colabterm host
colabterm host -- --continue   # pass flags after -- to claude
```

You get a join line with IP, port, and a 6-digit code. Press Enter to attach your own terminal to the session.

### Join

```bash
colabterm join 192.168.0.108:4545 --code 146882 --name YourName
colabterm attach <session-id>   # reconnect later (`colabterm sessions` lists them)
```

## In-session keys

| Key | Effect |
|---|---|
| Typing | Sent to claude only if you are the **driver** (otherwise ignored + beep) |
| *(just type)* | If the driver has been idle ~2s, you become driver |
| **F2** | Take the wheel immediately |
| **F3** | Who is online |
| **F5** | Host only: copy join command to clipboard |
| **F4** | Leave (host ends the session for everyone) |
| **F1** | Show shortcut help in the title bar |

On laptops that need **Fn** for F-keys, use **Fn+F2**, etc. Legacy: **Ctrl-]** then `d` / `w` / `q` / `i` still works.

Status appears in the **terminal title** (e.g. `colabterm 6d229502 · watching Alex · 3 online`). Window size follows the driver.

## Owner commands (second terminal on the host)

```bash
colabterm invite
colabterm who
colabterm code              # show code; `colabterm code --new` rotates it
colabterm kick Someone
colabterm role Someone viewer
```

## Security & expectations

- **LAN-only** — not encrypted; intended for trusted office networks.
- The **driver** has full Claude Code power on the **host** (files, tools, permissions prompts).
- File edits happen on the host machine only.

## Develop

```bash
npm run typecheck
npm test
COLABTERM_CMD=/bin/bash colabterm host   # try without claude
```

Design notes (historical “gostty” name) live under [`docs/superpowers/`](docs/superpowers/).

## Contributing

Issues and pull requests are welcome on [GitHub](https://github.com/avinashjindal7866/colabterm). By contributing, you agree your contributions are licensed under the MIT License.

## Author

[Avinash Jindal](https://github.com/avinashjindal7866) — **colabterm** is an independent open-source project, not affiliated with Anthropic.