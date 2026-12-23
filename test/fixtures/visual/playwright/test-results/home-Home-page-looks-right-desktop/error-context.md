# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: home.spec.js >> Home page >> looks right
- Location: tests/home.spec.js:4:3

# Error details

```
Error: expect(Buffer).toMatchSnapshot(expected) failed

  140 pixels (ratio 0.05 of all image pixels) are different.

  Snapshot: hero.png

```

```
Error: expect(Buffer).toMatchSnapshot(expected) failed

  Expected an image 80px by 40px, received 80px by 50px. 

  Snapshot: menu/open.png

```

```
Error: A snapshot doesn't exist at /home/runner/work/shop/shop/tests/home.spec.js-snapshots/new-banner-desktop-linux.png, writing actual.
```

# Test source

```ts
  1  | const { test, expect } = require('@playwright/test');
  2  | const draw = require('../gen.cjs'), now = !!process.env.NOW;
  3  | test.describe('Home page', () => {
  4  |   test('looks right', async ({}, info) => {
  5  |     const w = info.project.name === 'phone' ? 30 : 80;
  6  |     expect.soft(draw(w, 40, [240, 240, 240], now ? [4, 6, 20, 5, [200, 30, 30]] : [4, 4, 20, 5, [30, 30, 200]])).toMatchSnapshot('hero.png');
  7  |     expect.soft(draw(w, now ? 50 : 40, [250, 250, 240])).toMatchSnapshot(['menu', 'open.png']);
  8  |     expect.soft(draw(w, 10, [1, 2, 3])).toMatchSnapshot('same.png');
> 9  |     if (now) expect.soft(draw(w, 12, [20, 120, 60])).toMatchSnapshot('new banner.png');
     |                                                      ^ Error: A snapshot doesn't exist at /home/runner/work/shop/shop/tests/home.spec.js-snapshots/new-banner-desktop-linux.png, writing actual.
  10 |   });
  11 |   test('no name: "quotes" & <b>', async () => { expect(draw(20, 20, now ? [9, 9, 9] : [200, 200, 9])).toMatchSnapshot(); });
  12 |   test('matches on the second try', async ({}, info) => { expect(draw(22, 22, now && !info.retry ? [9, 9, 9] : [230, 230, 230])).toMatchSnapshot('late.png'); });
  13 |   test('text', async () => { expect(now ? 'b' : 'a').toMatchSnapshot('t.txt'); });
  14 | });
  15 | 
```