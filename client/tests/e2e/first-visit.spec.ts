import { test, expect, type Locator } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });

async function reachable(control: Locator) {
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeInViewport({ ratio: 1 });
  await expect.poll(() => control.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.width >= 44 && box.height >= 44 &&
      node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  })).toBe(true);
}

for (const language of ['fr', 'en']) {
  test('first visit keeps both cookie choices reachable after rotation in ' + language, async ({ page }) => {
    await page.goto('/?lng=' + language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    const banner = page.getByRole('region', { name: /Cookie preferences|Préférences cookies/i });
    await expect(banner).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const reject = banner.getByRole('button', { name: /^(Refuser|Reject)$/i });
    const accept = banner.getByRole('button', { name: /^(Accepter|Accept)$/i });
    for (const [width, height, size] of [[320, 568, 200], [667, 320, 200], [375, 285, 150], [768, 1024, 200], [320, 568, 100]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(value => document.documentElement.style.fontSize = value + '%', size);
      await expect.poll(() => banner.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.top >= -1 && rect.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
      })).toBe(true);
      await banner.getByRole('link').scrollIntoViewIfNeeded();
      await expect(banner.getByRole('link')).toBeInViewport();
      await reachable(reject);
      await reachable(accept);
    }
    await page.getByRole('banner').getByRole('button', { name: /^(Cart|Panier)$/ }).tap();
    const cart = page.getByRole('dialog');
    await expect(cart).toBeVisible();
    await expect(banner).toBeHidden();
    await cart.getByRole('button', { name: /Close cart|Fermer le panier/i }).tap();
    await expect(banner).toBeVisible();
    await page.evaluate(() => document.documentElement.style.fontSize = '200%');
    await expect.poll(() => banner.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const chosen = language === 'fr' ? accept : reject;
    await reachable(chosen);
    await chosen.tap();
    await expect(banner).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('blessp_cookie_consent'))).toBe(language === 'fr' ? 'accepted' : 'rejected');
  });
}

test('a browser denying local storage can decline cookies and open the catalogue', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    });
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.name));
  await page.goto('/?lng=fr');
  const prompt = page.getByRole('region', { name: 'Préférences cookies' });
  await prompt.getByRole('button', { name: 'Refuser' }).tap({ timeout: 8000 });
  await expect(prompt).toBeHidden();
  await page.locator('.campaign-hero a[href="/shop"]').tap();
  await expect(page).toHaveURL(/\/shop$/);
  await expect(page.getByRole('link', { name: /Classic Black Hoodie/i }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

for (const code of ['PREVIOUS-CUSTOMER', { invalid: true }]) {
  test('first visit ignores a previous browser coupon of type ' + typeof code, async ({ page }) => {
    await page.addInitScript(saved => {
      localStorage.setItem('blessp_welcome_coupon', JSON.stringify({ code: saved, percent: 10 }));
    }, code);
    await page.goto('/?lng=en');
    await expect(page.getByRole('region', { name: 'Cookie preferences' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('PREVIOUS-CUSTOMER')).toHaveCount(0);
    await expect(page.locator('.campaign-hero h1')).toBeVisible();
  });
}
