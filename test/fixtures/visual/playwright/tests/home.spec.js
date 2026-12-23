const { test, expect } = require('@playwright/test');
const draw = require('../gen.cjs'), now = !!process.env.NOW;
test.describe('Home page', () => {
  test('looks right', async ({}, info) => {
    const w = info.project.name === 'phone' ? 30 : 80;
    expect.soft(draw(w, 40, [240, 240, 240], now ? [4, 6, 20, 5, [200, 30, 30]] : [4, 4, 20, 5, [30, 30, 200]])).toMatchSnapshot('hero.png');
    expect.soft(draw(w, now ? 50 : 40, [250, 250, 240])).toMatchSnapshot(['menu', 'open.png']);
    expect.soft(draw(w, 10, [1, 2, 3])).toMatchSnapshot('same.png');
    if (now) expect.soft(draw(w, 12, [20, 120, 60])).toMatchSnapshot('new banner.png');
  });
  test('no name: "quotes" & <b>', async () => { expect(draw(20, 20, now ? [9, 9, 9] : [200, 200, 9])).toMatchSnapshot(); });
  test('matches on the second try', async ({}, info) => { expect(draw(22, 22, now && !info.retry ? [9, 9, 9] : [230, 230, 230])).toMatchSnapshot('late.png'); });
  test('text', async () => { expect(now ? 'b' : 'a').toMatchSnapshot('t.txt'); });
});
