import { expect, type Page, type Locator } from '@playwright/test';

export class ShopPage {
  readonly heading: Locator;
  readonly collection: Locator;
  readonly productCards: Locator;
  readonly emptyState: Locator;

  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('main').getByRole('heading', { level: 1 });
    this.collection = page.getByRole('region', { name: 'Collection', exact: true });
    this.productCards = this.collection.getByRole('article');
    this.emptyState = this.collection.getByRole('heading', { name: 'No products found', exact: true });
  }

  async navigate(query = '') {
    await this.page.goto('/shop' + query);
    await this.waitForProductsLoaded();
  }

  async waitForProductsLoaded() {
    await expect(this.collection).toHaveAttribute('aria-busy', 'false');
    await expect(this.page.getByRole('main').getByRole('alert')).toHaveCount(0);
  }
}
