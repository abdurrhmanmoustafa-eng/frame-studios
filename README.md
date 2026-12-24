# Frame Studios

A Windows desktop app that makes videos with coding models, video models and an AI editor.

- **Run from source:** `npm install`, then `npm start`. Needs Node 22 or newer.
- **Build the installer:** `npm run dist` puts it in `release/`. It updates an earlier version and keeps your projects.
- **Redraw the icon:** `npm run icon`.

| Section | What it does |
| --- | --- |
| Assistant | Turns a request into pieces of work. Nothing runs until you say yes. |
| Code Studio | Coding models write the video scene by scene, in 34 styles |
| AI editor | Edit any video by chat, transcript or timeline |
| Generate | Clips and pictures from services or from models on this computer |
| Shot planner | Shots, lenses, light and a cast that stays the same, then film and cut |
| Shorts, Ads, Remix, Apps | One job each |
| Library, Boards | Pictures, fonts, sounds, icons and reference videos the AI can use |

## Choosing a model

The model picker is in the title bar, on Home, in the brief and in the Assistant. Pick one model for everything, or a different one for each job, plus a backup that takes over when a plan or credit runs out.

| How you pay | What to connect |
| --- | --- |
| A subscription | Claude Code, Codex, GitHub Copilot, Grok Build, or any program that speaks the [Agent Client Protocol](https://agentclientprotocol.com) |
| By use | An API key, or your own endpoint with as many models as you like |
| Nothing | A model server on this computer, such as Ollama or LM Studio |

For a subscription the app starts the official program that is already installed on your computer, in an empty folder with its tools off. You sign in inside that program. Frame Studios never sees your password or login, and it does not change the program.

A subscription is for the person who pays for it. If you give this app to other people, each person signs in with their own, and the terms of [Anthropic](https://code.claude.com/docs/en/legal-and-compliance) and the other services apply to you too. Google does not allow its Gemini sign-in in other programs, so Gemini works with an API key only.

## The library

`library/` ships with the app: open fonts, public domain pictures and CC0 sounds. Credits are in `Third-party licences.txt`.

Your own `.framewright` folder is linked, not copied. The app reads it where it is. Reference videos, the motion engine, its texture packs and the 500 sound pack stay in that folder, because their terms do not allow passing them on or do not say.

## Code

| Folder | What is in it |
| --- | --- |
| `electron/` | Main process: AI and video services, rendering, files, encrypted keys |
| `src/` | The window: pages, panels, player, timeline |
| `shared/` | Types, timeline rules, styles, templates, shot craft, reference notes |
| `lib/` | The scene runtime and built-in designs that videos are drawn with |
| `library/` | Fonts, pictures and sounds that ship with the app |
| `tests/` | `npm test` for the rules, `tests/ui-*.mjs` for the real window against a pretend server, `tests/ai.ts` for the AI flows, `tests/plans.ts` for subscriptions |

Set `FS_EXE` to a built `Frame Studios.exe` to test the packaged app. Set `FS_DATA_DIR` to keep test data apart from your own.

## Licences

The app's own code has no open licence yet: you can read it, but ask before you reuse it. Fonts, pictures, sounds, icons and libraries keep their own licences, listed in `library/`, `build/notices/` and the `Third-party licences.txt` that the build makes.
