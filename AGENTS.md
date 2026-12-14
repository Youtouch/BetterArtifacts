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
- Run `node tools/check.mjs <page>` before building, and `npm test` after changing the kit. A kit change bumps `VERSION`; then run `node tools/version.mjs` so the packages follow it (npm, Unity, the Godot add-on, the Unreal plugin). Change the Unreal bridge in `engines/unreal/review_kit_bridge.py` only; `version.mjs` copies it into the plugin.
- After changing the kit's layout or an example, open the page in a browser with `#rk-audit` at the end of its address: it lists text that is cut off or on top of other text, and controls hidden under the tips card (`ReviewKit.audit()` gives the same list).
