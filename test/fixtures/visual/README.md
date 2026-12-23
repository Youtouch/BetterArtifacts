What each test runner really leaves on disk, made small, for test/shots.test.mjs and the "Before/after action" workflow. Made on
23 December 2026 in /home/runner/work/shop/shop, the folder a GitHub runner would use, so the reports name files that aren't here.

- `playwright/`: @playwright/test 1.66.1, `npx playwright test -u`, then `NOW=1 npx playwright test`. The pictures are drawn by
  `gen.cjs` (pngjs) and compared with `toMatchSnapshot`, since no browser was at hand; the files, reports and paths are Playwright's
  own. The HTML report's viewer is cut out, its data is not.
- `jest/`: jest 30.5.2 with jest-image-snapshot 6.5.2, run the same way.
- `backstop/`: BackstopJS 6.3.25: its own file names, comparison and reports (`backstop.cjs` calls them). Only the browser that takes
  the screenshots is replaced, and the report's viewer is left out.
- `reg/`: reg-cli 0.19.0.
