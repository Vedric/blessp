import { test, expect } from '@playwright/test';
for (const route of ['/admin/inventory', '/admin/contact']) {
  test(`direct loading ${route} returns a private HTML document and redirects anonymous visitors`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    expect(response?.headers()['x-robots-tag']).toBe('noindex, follow');
    await expect(page).toHaveURL(/\/signin/);
    await expect(page.locator('main form')).toBeVisible();
    const api = await page.request.get('/api/v1' + route);
    expect(api.status()).toBe(401);
  });
}

test('CSP allows the sign-in and payment resources without allowing unrelated scripts', async ({ page, baseURL }) => {
  const fixtures = new Map([
    ['https://accounts.google.com/gsi/style', ['text/css', ':root { --gsi-style: loaded }']],
    ['https://accounts.google.com/gsi/probe', ['text/plain', 'connected']],
    ['https://assets.js.stripe.com/probe.js', ['text/javascript', 'document.documentElement.dataset.payment = "loaded"']],
    ['https://assets.js.stripe.com/probe.html', ['text/html', '<p>Payment frame</p>']],
  ]);
  const unexpected: string[] = [];
  await page.route('**/*', route => {
    const url = route.request().url();
    if (baseURL && new URL(url).origin === new URL(baseURL).origin) return route.continue();
    const fixture = fixtures.get(url);
    if (!fixture) {
      if (url.startsWith('https://unrelated.example/')) unexpected.push(url);
      return route.abort();
    }
    const [contentType, body] = fixture;
    return route.fulfill({ contentType, body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });

  await page.goto('/signin');
  await expect(page.locator('main form')).toBeVisible();
  const result = await page.evaluate(async () => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://accounts.google.com/gsi/style';
    const script = document.createElement('script');
    script.src = 'https://assets.js.stripe.com/probe.js';
    const denied = document.createElement('script');
    denied.src = 'https://unrelated.example/probe.js';
    const frame = document.createElement('iframe');
    frame.title = 'Payment probe';
    frame.src = 'https://assets.js.stripe.com/probe.html';
    document.body.append(frame);
    const load = (element: HTMLElement) => new Promise(resolve => {
      element.onload = () => resolve(true);
      element.onerror = () => resolve(false);
      document.head.append(element);
    });
    const [connection, , , allowed] = await Promise.all([
      fetch('https://accounts.google.com/gsi/probe').then(response => response.text()).catch(() => 'blocked'),
      load(css), load(script), load(denied),
    ]);
    const root = document.documentElement;
    return {
      connection, style: getComputedStyle(root).getPropertyValue('--gsi-style').trim(),
      script: root.dataset.payment, allowed,
    };
  });

  expect(unexpected).toEqual([]);
  expect(result).toEqual({ connection: 'connected', style: 'loaded', script: 'loaded', allowed: false });
  await expect(page.frameLocator('iframe[title="Payment probe"]').getByText('Payment frame')).toBeVisible();
});
