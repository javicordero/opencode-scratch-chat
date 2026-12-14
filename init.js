// Wiring only: services in, modules out. Every rule lives in src/*.js.
const plugin = require("@opencode/plugin");

const paths = require("./src/paths");
const { createFs } = require("./src/fs");
const { createSdk } = require("./src/sdk");
const { createState } = require("./src/state");
const { createWorkspaces } = require("./src/workspaces");
const { createProjects } = require("./src/projects");
const { createConvert } = require("./src/convert");
const { createGroup, createNamer } = require("./src/group");
const { createUi } = require("./src/ui");
const { register } = require("./src/commands");

module.exports = plugin.defineWindow((ctx) => {
    const Process = ctx.GetService("Process");
    const Server = ctx.GetService("Server");
    const Store = ctx.GetService("Store");
    const Layout = ctx.GetService("Layout");
    const Sessions = ctx.GetService("Sessions");
    const I18n = ctx.GetService("I18n");
    const Contracts = ctx.GetService("Contracts");
    const Commands = ctx.GetService("Commands");
    const App = ctx.GetService("App");

    // The Rune VM exposes no `process`, so paths cannot detect the host on its own.
    // AppService.Platform is "windows" | "linux" | "web"; paths normalises it
    // (a "web" build keeps the default rules) and fs accepts the same spelling.
    const platform = App.Platform;
    paths.configurePlatform(platform);

    // One signal for everything the plugin draws: settings, the session list, the group name.
    const Changed = ctx.CreateSignal();
    const t = (key, params) => {
        try {
            return I18n.T(key, params);
        } catch (error) {
            return key;
        }
    };

    const fs = createFs(Process, { platform });
    const sdk = createSdk(Server);
    const state = createState({ Store, Changed });
    const workspaces = createWorkspaces({ sdk, fs, state, Layout, Sessions, now: () => Date.now() });
    const projects = createProjects({ sdk, fs, state, Layout });
    const convert = createConvert({ sdk, fs, state, Sessions });
    const group = createGroup({ sdk, state, workspaces });
    const ui = createUi(ctx, { workspaces, projects, convert, group, state, t, Changed, platform });

    register(ctx, { workspaces, projects, convert, ui, state, t, group });

    // The app half's menubar (app.js) reaches these window-side actions through this contract.
    // Per window: when several windows provide it, the last one wins.
    Contracts.Provide("scratch-chat.actions", {
        newSession: () => {
            Commands.Run("scratch-chat.new");
        },
        startProject: () => {
            ui.openStartProject();
        },
        canConvert: () => ui.canConvert(),
        convert: () => {
            ui.openConvert();
        },
    });

    const namer = createNamer(group);

    // ensureNamed already creates and checks the root; do that work once per attempt.
    namer.attempt();
    try {
        Sessions.Changed.Connect(() => namer.onSessionsChanged(Sessions));
    } catch (e) {
        // The startup attempt still runs if the host cannot connect the signal.
    }
});
