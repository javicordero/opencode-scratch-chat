<div align="center">

<h1>Scratch Chat</h1>

<p>Start with a conversation, end with a project.</p>

<p>A plugin for OpenCode Desktop V2 that lets you explore ideas without creating a project first.</p>

<p>
  <a href="https://www.npmjs.com/package/opencode-scratch-chat"><img src="https://img.shields.io/npm/v/opencode-scratch-chat?style=flat-square" alt="npm version"></a>
  <a href="https://x.com/javicordero_dev"><img src="https://img.shields.io/badge/X-@javicordero__dev-000000?style=flat-square&amp;logo=x" alt="X"></a>
</p>

<p><a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="https://github.com/javicordero/opencode-rune-scratch-chat">Rune version</a></p>

</div>

By default, OpenCode requires you to start every session within a project.

Whenever I had an idea for a new project, I would open ChatGPT or Claude, iterate on the idea until it took shape, and then ask for a prompt to take into OpenCode and start building.

Why not do all of that directly in OpenCode?

That's why I built Scratch Chat. Start a conversation without a project, explore your ideas, and turn it into a project whenever you're ready, keeping your files and conversation history.

No switching tools. No copying prompts. No losing context.

![Animated preview of Scratch Chat](docs/assets/teaser.gif)

## Features

- **New Scratch Chat** — Start a conversation without selecting or creating a project.
- **Convert to Project** — Turn a scratch chat into an independent project, keeping its files and conversation history.
- **New Project** — Create a project, choose its location, initialize Git and start working without leaving OpenCode.

## Installation

### Using your AI agent

Copy and paste this prompt into your agent:

```text
Install opencode-scratch-chat for OpenCode Desktop V2 by adding it to the plugins array in my global opencode.json. Preserve my existing configuration and restart OpenCode.
```

### Manual installation

Add the OpenCode plugin to your global `opencode.json`:

```json
{
  "plugins": ["opencode-scratch-chat"]
}
```

Restart OpenCode and check Settings → Extensions → Plugins.

Available on [npm](https://www.npmjs.com/package/opencode-scratch-chat).

## Shortcuts

| Action | Shortcut |
| --- | --- |
| New Scratch Chat | `Ctrl+Alt+Shift+N` |
| New Project | `Ctrl+Alt+Shift+M` |
| Convert to Project | `Ctrl+Shift+C` |

Shortcuts can be customized in OpenCode's settings.

You can also change the scratch workspace location and enable or disable Git initialization for new projects.

## Compatibility

- OpenCode Desktop V2 (target version: 2.4.5).
- Windows, macOS and Linux.
- Git installed.

Currently verified on Windows. macOS and Linux are pending manual validation.

The GUI plugin API is experimental and may introduce breaking changes between OpenCode releases. Scratch workspaces provide organizational separation, not a security sandbox.

## Documentation

- [Architecture](docs/ARCH.md)
- [Limitations](docs/LIMITATIONS.md)
- [Development and validation](docs/VALIDATION.md)
- [Changelog](CHANGELOG.md)

## Author

Built and maintained by Javier Cordero.

Follow me for new projects, software development and AI experiments.

[GitHub](https://github.com/javicordero) · [X / Twitter](https://x.com/javicordero_dev) · [LinkedIn](https://www.linkedin.com/in/javier-cordero-toscano/)

## License

[MIT](LICENSE)

An independent, open source plugin for OpenCode.
