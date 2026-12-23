# Coding agents

One command makes BetterArtifacts work in the agent you use. It then knows when to make you a review page, and gets your answer
when you press **Send**: nothing to copy and paste.

In your project's folder (you need [Node](https://nodejs.org) 18 or newer):

```
npx github:Youtouch/BetterArtifacts setup
```

It finds which agents the project uses, shows every line it wants to write, and asks. Name them if you like: `setup claude cursor`.

What it writes, in this project only:

- the three **skills** (make a page, make one from a game engine, read the feedback), in the folder your agent reads skills from;
- the **MCP server's entry** in your agent's own settings file. The rest of that file stays as it is, comments included.

Then ask for something you have to see: "show me three looks for the health bar as a review page".

| Add this | and |
|---|---|
| `--dry` | it only shows what it would write |
| `--write` | the agent can also build pages and answer under your notes, inside this project's folder only |
| `--agents-md` | `AGENTS.md` gets a short paragraph about reviews |
| `--hook` | Claude Code wakes up by itself when you press Send (below) |
| `--global` | it goes in your home folder, for every project |
| `--npx` | the files hold no path of your computer, so a team can share them; each start asks GitHub, so it needs the internet |
| `--remove` | it takes out what it added. Anything you changed since stays |

The server runs on your computer, started by your agent. It looks for `.json` feedback files in the project and in Downloads,
and sends nothing anywhere itself; what it finds goes to your agent, and so to the company behind it. Review pages never talk to it.

## Claude Code

`setup claude` writes `.claude/skills` and `.mcp.json`. Start `claude` there and allow the server when it asks.
Or as a plugin, for every project: `/plugin marketplace add Youtouch/BetterArtifacts`, then `/plugin install betterartifacts@betterartifacts`.
Use one of the two, or everything is there twice.

`--hook` adds a hook to `.claude/settings.json`: after each turn it waits in the background, for up to an hour, and a Send wakes the
session, which costs a turn. It is off unless you ask, and does nothing in `claude -p`.

## Cursor

`setup cursor` writes `.agents/skills` and `.cursor/mcp.json`.
If the server doesn't show, turn it on in Cursor's MCP settings.

## OpenAI Codex

`setup codex` writes `.agents/skills` and `.codex/config.toml`. Codex reads that file only in a project you trust; it asks.
Skills only, as a plugin: `codex plugin marketplace add Youtouch/BetterArtifacts`, then `codex plugin add betterartifacts@betterartifacts`.

## Gemini CLI

`setup gemini` writes `.agents/skills` and `.gemini/settings.json`. `/mcp` and `/skills list` show what it found.
Or as an extension, for every project: `gemini extensions install https://github.com/Youtouch/BetterArtifacts`.

## GitHub Copilot

`setup copilot` writes `.agents/skills` and `.mcp.json`, for VS Code and the Copilot command line.
In VS Code, **Chat: Open Customizations** lists it under **MCP Servers**. It doesn't use `.vscode/mcp.json`, which VS Code is retiring.

## Windsurf

`setup windsurf` writes `.agents/skills` and `.devin/mcp_config.json`: Windsurf is called Devin Desktop now, and those are its files.
An older Windsurf knows only the settings of the whole computer, so update it, or paste the entry in its MCP settings yourself.

## Zed

`setup zed` writes `.agents/skills` and `.zed/settings.json`.
Zed uses them only once you trust the folder; it asks when you open it.

## opencode

`setup opencode` writes `.agents/skills` and `opencode.json` (or the `.jsonc` you have).
Restart opencode; `opencode mcp list` shows it.

## Another agent

Skills: copy `skills/` where it reads `SKILL.md` files. MCP server: `npx -y github:Youtouch/BetterArtifacts mcp --root . --root ~/Downloads`.

**What the agent can do with it:** list and read feedback, wait for Send (`wait_for_feedback`), merge several people's, turn notes into
issues or into a file for [another app](.) (`export_notes`). With `--write`: `build_review` and `reply_feedback`. A wait is 50 seconds
unless the agent asks for more, since some agents stop a tool after a minute; then it asks again.

### Keeping a review short in an agent's context

- Start with `list_feedback` and `{"limit":5}`. Add `"offset":5` for the next five, or filter by `review` and `round`. A list returns up to 2,000 summaries, newest first.
- Pass the returned `file` to `read_feedback` for the digest. For a session, pass its `page` number too. The server opens the named file directly. Use `"full":true` only when you need the underlying feedback fields.
- Ask `review_format` for `{"doc":"feedback","section":"index"}`, then request one heading, such as `{"doc":"feedback","section":"Several reviewers"}`. Omit `section` for the whole guide.
- To see one app's settings, call `export_notes` with just `{"to":"resolve"}`. Add a feedback file or review id to export. The server loads the selected adapter on demand.

The server skips hidden paths, links below each root, and files larger than 5 MB. If feedback lives behind a folder link, add the target directory as another `--root`.

**Checked** (December 2026, on Linux): Codex 0.180, Gemini CLI and opencode 1.19 list the server from the files setup writes, and
Gemini and opencode connect to it and find the skills. Gemini installs the extension and Codex the plugin. Claude Code 2.1 installs the
plugin, connects to the server, and the hook wakes an idle session (with a stand-in for the model). The server itself: with the
official Python MCP library, in the current protocol (2026-07-28) and the older one.
**Not checked:** Cursor, Copilot, Windsurf and Zed (written from their documentation, never opened there); opencode 2; a real
model using any of it; macOS and Windows.
