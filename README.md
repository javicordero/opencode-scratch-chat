<h1 align="center">Scratch Chat</h1>

<p align="center"><strong>Start with a conversation, end with a project.</strong></p>

<p align="center">A native plugin for OpenCode Dev (Rune-based desktop) that lets you explore ideas without creating a project first.</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-242424?style=flat-square&labelColor=161616"></a>
  <a href="docs/INSTALL.md"><img alt="Platforms: Windows and Linux" src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20Linux-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Version 2.1.2" src="https://img.shields.io/badge/version-2.1.2-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Plugin contract 1.20" src="https://img.shields.io/badge/contract-1.20-242424?style=flat-square&labelColor=161616"></a>
  <a href="https://x.com/javicordero_dev"><img alt="X: @javicordero_dev" src="https://img.shields.io/badge/X-@javicordero__dev-000000?style=flat-square&logo=x&logoColor=white"></a>
</p>

<p align="center">
  <strong>Enjoying Scratch Chat?</strong><br>
  <a href="https://ko-fi.com/javicordero"><img alt="Support development on Ko-fi" src="https://img.shields.io/badge/Support%20development%20on%20Ko--fi-242424?style=flat&amp;logo=ko-fi&amp;logoColor=white" height="26"></a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="https://github.com/javicordero/opencode-scratch-chat/tree/legacy/electron">Electron 1.x</a>
</p>

By default, OpenCode requires you to start every session within a project.

Whenever I had an idea for a new project, I would open ChatGPT or Claude, iterate on the idea until it took shape, and then ask for a prompt to take into OpenCode and start building.

Why not do all of that directly in OpenCode?

That's why I built Scratch Chat. Start a conversation without a project, explore your ideas, and turn it into a project whenever you're ready, keeping your files and conversation history.

No switching tools. No copying prompts. No losing context.

[![A scratch chat about a focus timer is converted into a project, keeping its conversation and files](docs/media/demo.webp)](https://raw.githubusercontent.com/javicordero/opencode-scratch-chat/main/docs/media/demo.mp4)

<p align="center"><sub><a href="https://raw.githubusercontent.com/javicordero/opencode-scratch-chat/main/docs/media/demo.mp4">Watch the video with sound</a> · 0:18 · MP4 · Animated recreation of the interface</sub></p>

## Features

- **New Scratch Chat** — Start a conversation without selecting or creating a project.
- **Convert to Project** — Turn a scratch chat into an independent project, keeping its files and conversation history.
- **New Project** — Create a project, choose its location, initialize Git and start working without leaving OpenCode.
- **Scratch Chats** — Keep your scratch conversations organized within a shared project group.
- **Check for updates** — On Linux, check, download, verify and install a newer release from the plugin settings after confirming, with release notes and a backup.

## Installation

This version targets **native OpenCode Desktop (Rune)**. For Electron, keep [version 1.2.2](https://github.com/javicordero/opencode-scratch-chat/tree/legacy/electron). Upgrading an existing Rune install? Use `--force` (Linux) or `-Force` (Windows) in the same profile.

### Using your AI agent

Copy and paste this prompt into your agent:

```text
Install the Scratch Chat plugin for OpenCode Desktop from https://github.com/javicordero/opencode-scratch-chat using the installation script for my operating system. Preserve my existing configuration and workspaces. When finished, tell me to restart OpenCode and accept the plugin trust prompt.
```

### Manual installation

Clone the repository:

```sh
git clone https://github.com/javicordero/opencode-scratch-chat.git
cd opencode-scratch-chat
```

**Windows**

```powershell
powershell -NoProfile -File scripts/install.ps1
```

**Linux**

```sh
bash scripts/install.sh
```

Commands default to the `dev` profile. For `stable` or `beta`, append `--channel stable` on Linux or `-Channel stable` on Windows, replacing `stable` with your channel. Each profile has its own settings.

Restart OpenCode and select **Enable**. Scratch Chat uses `process` for files and Git, `network` only for the manual update check, and `server-write` for sessions and projects.

See the [installation guide](docs/INSTALL.md) for updates, uninstallation and troubleshooting.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| New Scratch Chat | `Ctrl+Alt+Shift+N` |
| New Project | `Ctrl+Alt+Shift+M` |
| Convert to Project | `Ctrl+Shift+C` |

Shortcuts can be customized in OpenCode's settings.

You can also change the scratch workspace location, configure Git initialization and choose whether to display actions in the titlebar.

## Compatibility

- OpenCode Desktop with plugin contract 1.20 or a compatible newer 1.x version.
- Windows and Linux.
- Git installed.

Scratch workspaces provide organizational separation, not a security sandbox.

## Documentation

- [Installation](docs/INSTALL.md)
- [Architecture](docs/ARCH.md)
- [Limitations](docs/LIMITATIONS.md)
- [Releasing](docs/RELEASING.md)
- [Changelog](CHANGELOG.md)

## Author

Built and maintained by Javier Cordero.

Follow me for new projects, software development and AI experiments.

[GitHub](https://github.com/javicordero) · [X / Twitter](https://x.com/javicordero_dev) · [LinkedIn](https://www.linkedin.com/in/javier-cordero-toscano/)

## License

[MIT](LICENSE)

An independent, open source plugin for OpenCode Desktop.
