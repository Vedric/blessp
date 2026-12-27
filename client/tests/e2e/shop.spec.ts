import { test, expect } from '@playwright/test';
import { ShopPage } from './pages/shop.page';

test.describe('Shop', () => {
  test('shop page loads and displays the collection heading', async ({ page }) => {
    const shopPage = new ShopPage(page);
    await shopPage.navigate();

    await expect(shopPage.heading).toBeVisible();
  });

  test('the seeded collection shows actual products', async ({ page }) => {
    const shopPage = new ShopPage(page);
    await shopPage.navigate();
    await expect(shopPage.emptyState).toHaveCount(0);
    await expect(shopPage.productCards.first()).toBeVisible();
    await expect(shopPage.productCards.first().getByRole('link')).toHaveAttribute('href', /^\/products\/.+/);
  });

  test('an empty category offers a way back to actual products', async ({ page }) => {
    const shopPage = new ShopPage(page);
    await shopPage.navigate('?category=missing-e2e-category');
    await expect(shopPage.productCards).toHaveCount(0);
    await expect(shopPage.emptyState).toBeVisible();
    await shopPage.collection.getByRole('button', { name: 'View All Products' }).click();
    await expect(page).toHaveURL('/shop');
    await shopPage.waitForProductsLoaded();
    await expect(shopPage.productCards.first()).toBeVisible();
    await expect(shopPage.emptyState).toHaveCount(0);
  });

  test('category filter buttons are visible on desktop', async ({ page }) => {
    // Set desktop viewport to ensure desktop buttons are visible
    await page.setViewportSize({ width: 1280, height: 720 });
    const shopPage = new ShopPage(page);
    await shopPage.navigate();

    // Each category button should be present
    await expect(page.getByRole('button', { name: 'All' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hoodies' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pants' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sets' })).toBeVisible();
  });

  test('clicking a category updates the URL', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const shopPage = new ShopPage(page);
    await shopPage.navigate();

    // Click on Hoodies category
    await page.getByRole('button', { name: 'Hoodies' }).click();

    await expect(page).toHaveURL(/category=Hoodies/);
  });

  test('product detail page loads when clicking a product', async ({ page }) => {
    const shopPage = new ShopPage(page);
    await shopPage.navigate();
    const card = shopPage.productCards.filter({ has: page.getByRole('heading', { name: 'Ocean Blue Hoodie', exact: true }) });
    await expect(card).toBeVisible();
    const name = await card.getByRole('heading').innerText();
    const link = card.getByRole('link');
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^\/products\/.+/);
    await link.click();
    await expect(page).toHaveURL(href!);
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  });

  test('search page loads when navigating to /search', async ({ page }) => {
    await page.goto('/search');
    await page.waitForLoadState('networkidle');

    await expect(page).toHaveURL('/search');
  });
});
