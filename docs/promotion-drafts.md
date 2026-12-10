# Promotion drafts

Prepared 2026-12-09. **Do not post before `npm publish`** — nothing here is published yet.

Common note for both drafts: **Reemplazar [NPM_LINK] por https://www.npmjs.com/package/opencode-scratch-chat y confirmar el comando exacto tras el publish.**

---

## 1) Reddit

- **Platform:** Reddit
- **Channel:** r/opencode
- **Send:** right after `npm publish`
- **Note:** Reemplazar [NPM_LINK] por https://www.npmjs.com/package/opencode-scratch-chat y confirmar el comando exacto tras el publish
- **Context:** no public rules configured; the mod's only guidance is "post anything relevant to the community"; other plugin showcases are visible; no flair requirement evident.

### Title

```text
Scratch Chat: one-click scratch chats for OpenCode Desktop V2 (Windows, experimental)
```

### Body (≤180 words)

```text
I built Scratch Chat, a GUI plugin for OpenCode Desktop V2 that turns "start a scratch conversation" into one click.

Every scratch chat gets its own folder under a single workspace root that holds one .git, so the app shows one project ("Scratch Chats") while each conversation works in its own directory. A second flow promotes a chat into a real project folder, keeping its id and history.

- New scratch chat with no dialog, plus new-project and convert from the bottom strip, composer pill or palette
- English and Spanish UI, rebindable shortcuts, a settings page
- Honest caveat: the GUI plugin API is experimental, so pin the app version

Requirements: OpenCode Desktop V2, Windows 10/11, git on PATH.

Install: [NPM_LINK]
npm install opencode-scratch-chat (comando a confirmar)

Repo: https://github.com/javicordero/opencode-scratch-chat [TODO: keep only if the repo already has public content]

Feedback welcome, especially from Windows users trying the flows.

[screenshot]
```

### Rules checklist

- [x] Relevant to the community: an OpenCode plugin showcase, same shape as other showcases seen there.
- [x] No flair required (none evident).
- [x] Body is under 180 words.
- [x] No claim that it is already on npm; install link stays as `[NPM_LINK]` and the command is marked "to confirm".
- [x] Repo link carries a TODO to include it only if the repo has public content.
- [x] Honest framing: experimental GUI plugin API, Windows-only, no overpromising.
- [x] No spam tone; ends with an invitation to feedback.

---

## 2) Discord

- **Platform:** Discord
- **Channel:** `#community-projects` (OpenCode server)
- **Send:** right after `npm publish`
- **Note:** Reemplazar [NPM_LINK] por https://www.npmjs.com/package/opencode-scratch-chat y confirmar el comando exacto tras el publish
- **Context:** literal server rules: "No spam, mass DMs, link drops, or off-topic marketing. Personal projects can be shared in #community-projects"; "Use the right channel for the right thing"; "Keep public channels in English"; "Be respectful".

### Message (≤90 words, no heavy markdown)

```text
Hey! I made Scratch Chat, a small GUI plugin for OpenCode Desktop V2 (Windows): scratch chats in one click, each conversation in its own folder under one workspace root with a single .git. There's also convert-to-project, for a chat folder and for the root conversation. It's experimental (the GUI plugin API is experimental) and Windows-only, so no promises. Install: [NPM_LINK] — npm install opencode-scratch-chat (comando a confirmar). Repo: https://github.com/javicordero/opencode-scratch-chat [TODO: only if the repo is public]. Feedback welcome!
```

### Rules checklist

- [x] Posted in `#community-projects`, the channel allowed for personal projects (the right channel).
- [x] English, as required in public channels.
- [x] Not spam, no mass DMs, no bare link drop (each link has context), on-topic for OpenCode.
- [x] Respectful, plain tone; no heavy markdown.
- [x] Under 90 words.
- [x] No claim that it is already on npm; `[NPM_LINK]` placeholder and "to confirm" command only.
- [x] Repo link carries a TODO to include it only if the repo is public.
- [x] Honest framing: experimental API, Windows-only.
