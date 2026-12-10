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

![Animated preview of Scratch Chat](docs/assets/teaser.gif)

## Why Scratch Chat?

Not every conversation needs a project.

Sometimes you just want to explore an idea, ask a question or prototype something. Scratch Chat lets you do all of that directly in OpenCode and turn the conversation into a project whenever you're ready.

No switching tools. No copying prompts. No losing context.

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

Add the plugin to your global `opencode.json`:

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
