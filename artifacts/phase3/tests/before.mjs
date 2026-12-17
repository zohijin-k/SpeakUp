import { browser, setup, base } from '../../phase2/tests/browser.mjs';
const b = await browser();
try {
  const { p } = await setup(b);
  for (const [width, height, theme] of [
    [1440, 900, 'light'],
    [390, 844, 'dark'],
    [1280, 720, 'light'],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate((theme) => localStorage.setItem('speakup-theme', theme), theme);
    for (const name of [
      'index',
      'create-project',
      'practice',
      'dashboard',
      'report',
      'focus-selection',
      'practice-situation',
      'loading',
    ]) {
      await p.goto(base + name + '.html');
      await p.waitForTimeout(350);
      console.log(
        width,
        name,
        await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]),
      );
      for (const fullPage of [false, true])
        await p.screenshot({
          fullPage,
          path:
            'artifacts/phase3/before/' +
            name +
            '-' +
            width +
            '-' +
            theme +
            (fullPage ? '-full' : '') +
            '.jpg',
          quality: 73,
        });
    }
  }
} finally {
  await b.close();
}
