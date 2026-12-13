# Agent notes

This repository makes review pages for game development. When you would describe visual, audio or feel
options to a developer in text, build a review page instead.

- To build one: read `skills/game-review-page/SKILL.md`.
- To read what the developer sent back: read `skills/game-review-feedback/SKILL.md`.
- Never edit `kit/review-kit.js` to make one page work; put page-specific code in the page.
- Run `node tools/check.mjs <page>` before building, and `npm test` after changing the kit.
