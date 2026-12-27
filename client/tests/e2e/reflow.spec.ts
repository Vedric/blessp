import { expect, test } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('preferred_language', 'en');
    localStorage.setItem('blessp_cookie_consent', 'rejected');
  });
});

for (const language of ['fr', 'en']) {
  test('header actions stay separate and reachable after resizing in ' + language, async ({ page }) => {
    await page.goto('/?lng=' + language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    const header = page.getByRole('banner');
    await expect(header.getByRole('button', { name: language === 'fr' ? 'Panier' : 'Cart' })).toBeVisible();
    await expect(page.locator('.campaign-hero h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[320, 568], [667, 320], [768, 1024], [1024, 768], [1440, 900], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
      for (const percent of [100, 125, 150, 200]) {
        await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, percent);
        const problems = await header.evaluate(async root => {
          // Wait for the resized container to lay out before hit testing in WebKit.
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const actions = [...root.querySelectorAll('button, a')].filter(el => el.getClientRects().length);
          const issues: string[] = [];
          if (actions.length < 6) issues.push('missing controls');
          const html = document.documentElement;
          if (html.scrollWidth > html.clientWidth + 1) issues.push('horizontal page scroll');
          for (const el of document.querySelectorAll('.campaign-hero a, main h3, footer button[type=submit]')) {
            const box = el.getBoundingClientRect();
            if (box.left < 0 || box.right > html.clientWidth) issues.push(el.textContent + ' clipped');
          }
          let previousRight = 0;
          for (const el of actions) {
            const box = el.getBoundingClientRect();
            const name = el.getAttribute('aria-label') || el.textContent;
            if (box.height < 44 || box.width < 44 || box.left < 0 || box.right > document.documentElement.clientWidth) {
              issues.push(name + ' outside or too small');
            }
            if (box.left < previousRight) issues.push(name + ' overlaps the previous action');
            previousRight = box.right;
            // Hit testing rounds fractional coordinates differently across engines.
            for (const x of [Math.ceil(box.left) + 1, Math.round(box.left + box.width / 2), Math.floor(box.right) - 1]) {
              if (!el.contains(document.elementFromPoint(x, box.top + box.height / 2))) issues.push(name + ' covered');
            }
          }
          return issues;
        });
        expect(problems, width + 'px at ' + percent + '%').toEqual([]);
      }
    }
    await header.getByRole('button', { name: language === 'fr' ? 'Panier' : 'Cart' }).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}

test('landscape search keeps the final result reachable after rotation', async ({ page }) => {
  await page.goto('/shop');
  await page.getByRole('banner').getByRole('button', { name: 'Search', exact: true }).tap();
  const panel = page.getByRole('dialog');
  await panel.getByRole('textbox').fill('hoodie');
  const results = panel.getByRole('link', { name: 'View all results' });
  await expect(results).toBeVisible();
  await page.setViewportSize({ width: 667, height: 320 });
  await results.scrollIntoViewIfNeeded();
  await expect(results).toBeInViewport({ ratio: 1 });
  await results.tap();
  await expect(page).toHaveURL(/\/search\?q=hoodie/);
  await expect(panel).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

test('open filters remain usable across the desktop breakpoint', async ({ page }) => {
  await page.goto('/shop');
  await page.getByRole('button', { name: 'Filters', exact: true }).tap();
  const filters = page.getByRole('dialog', { name: 'Filters' });
  await filters.getByRole('button', { name: 'M', exact: true }).tap();
  await page.setViewportSize({ width: 1024, height: 768 });
  await filters.getByRole('button', { name: 'Show Results' }).tap();
  await expect(filters).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  await expect(page.getByRole('button', { name: 'M', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('shop categories and sorting stay reachable with large text in both orientations', async ({ page }) => {
  await page.goto('/shop');
  const main = page.locator('main');
  const trigger = main.locator('button[aria-expanded]').filter({ hasText: /Newest|Price: High to Low/ });
  const option = (name: string) => main.getByRole('button', { name, exact: true }).and(main.locator('button:not([aria-expanded])'));
  await expect(trigger).toHaveText('Newest');
  await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
  for (const [width, height] of [[320, 568], [667, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await expect(main.getByRole('button', { name: 'Sets', exact: true })).toHaveCount(1);
    await trigger.tap();
    const expensive = option('Price: High to Low');
    await expensive.scrollIntoViewIfNeeded();
    await expect(expensive).toBeInViewport({ ratio: 1 });
    await expensive.tap();
    await expect(page).toHaveURL(/sort=price%3Adesc/);
    await expect(trigger).toHaveText('Price: High to Low');
    await expect(expensive).toHaveCount(0);
    await trigger.tap();
    await option('Newest').tap();
    await expect(page).not.toHaveURL(/sort=price%3Adesc/);
    await expect(trigger).toHaveText('Newest');
    await expect(option('Newest')).toHaveCount(0);
  }
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await trigger.focus();
  await page.keyboard.press('Tab');
  await expect(option('Newest')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await main.getByRole('button', { name: 'Sets', exact: true }).tap();
  await expect(page).toHaveURL(/category=Sets/i);
});
