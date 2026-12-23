# Agent notes

This repository makes review pages for game development. When you would describe visual, audio or feel
options to a developer in text, build a review page instead.

- Working in a Unity project: follow [docs/QUICKSTART-UNITY.md](docs/QUICKSTART-UNITY.md); in Unreal,
  [docs/QUICKSTART-UNREAL.md](docs/QUICKSTART-UNREAL.md). Page format on one page: [docs/REVIEW-JSON.md](docs/REVIEW-JSON.md).
- Working in an Unreal project: [docs/ENGINES.md](docs/ENGINES.md) and `skills/game-review-from-engine/SKILL.md`.
- Where it goes (local by default, claude.ai, or any web host): [docs/PIPELINES.md](docs/PIPELINES.md).
- To build one: read `skills/game-review-page/SKILL.md`.
- To read what the developer sent back: read `skills/game-review-feedback/SKILL.md`.
- Never edit `kit/review-kit.js` to make one page work; put page-specific code in the page.
- Run `node tools/check.mjs <page>` before building, and `npm test` after changing the kit (`npm test -- live review` runs only the tests with those words in their name). A kit change bumps `VERSION`; then run `node tools/version.mjs` so the packages follow it (npm, Unity, the Godot add-on, the Unreal plugin). Change the Unreal bridge in `engines/unreal/review_kit_bridge.py` only; `version.mjs` copies it into the plugin.
- The panels for people inside the engines (Godot `panel.gd` + `notes.gd`, Unity `ReviewNotes*.cs`, Unreal `review_kit_panel/`) and the After Effects script read the same files the same way as `connect/apps/review_notes.py`: `test/files/engine-notes/expected.json` is what each must give. A change goes in the Python reader first; then `python3 test/py/engine_notes.py` writes that file again, and the others follow.
- Where a new control goes in the kit, so the page stays quiet as it gains features:
  - Something that changes how you look at the pictures: a row in the **View** menu (`flyRow` in `buildShell`).
  - Something that takes feedback in or out, or is about the whole page: a row in the **More** menu.
  - A drawing tool or a property of a mark: the marking bar, which shows only while marking.
  - The rail on the left holds only what everyone uses, each with its name. A new tool there needs a strong reason.
  - Only **Send** is solid in the accent color. On, picked and selected are a tint (`--rk-tint`, `--rk-acc-t`).
  - Name it in a word a first-time reviewer knows; show it only on pages that can use it (`need`, `applyNeeds`).
- What a page keeps or receives (a draft, a feedback file, a link, live review) is read through `cleanSession`, `cleanMark` and `cleanReviewer`: a new field of a mark or a session has to be let through there, checked, or it is lost on a reload. Text from outside is always written with `esc()`.
- After changing the kit's layout or an example, open the page in a browser with `#rk-audit` at the end of its address: it lists text that is cut off or on top of other text, and controls hidden under the tips card (`ReviewKit.audit()` gives the same list).
