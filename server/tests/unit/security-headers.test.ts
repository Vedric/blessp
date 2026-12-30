import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { Env } from '../../src/core/config/env';
import { securityHeaders } from '../../src/core/middleware/security.headers';

jest.mock('../../src/core/config/env', () => ({ Env: { NODE_ENV: 'test' } }));

describe('CSP and HTTPS enforcement', () => {
  it.each(['development', 'test', 'production'] as const)('serves appropriate transport policies in %s', async (environment) => {
    Env.NODE_ENV = environment;
    const app = express(); app.use(helmet(), securityHeaders);
    app.get('/', (_request, response) => response.send('local browser fixture'));
    const response = await request(app).get('/').expect(200);
    const checkout = await request(app).get('/checkout?redirect_status=succeeded');
    expect(checkout.headers['cache-control']).toContain('no-store');
    expect(checkout.headers['referrer-policy']).toBe('no-referrer');
    expect(checkout.headers['permissions-policy']).toContain('payment=(self "https://js.stripe.com")');
    const csp = response.headers['content-security-policy'];
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    const sources = (name: string) => csp.split('; ').find((directive: string) => directive.startsWith(name + ' '))?.split(' ').slice(1);
    expect(sources('connect-src')).toEqual(expect.arrayContaining(['https://accounts.google.com/gsi/', 'https://api.stripe.com']));
    expect(sources('style-src')).toContain('https://accounts.google.com/gsi/style');
    for (const directive of ['script-src', 'frame-src']) {
      const policy = sources(directive);
      expect(policy).toEqual(expect.arrayContaining(['https://js.stripe.com', 'https://*.js.stripe.com']));
      for (const broad of ['*', 'https:', 'https://*.stripe.com', "'unsafe-inline'", "'unsafe-eval'"]) {
        expect(policy).not.toContain(broad);
      }
    }
    if (environment === 'production') {
      expect(csp).toContain('upgrade-insecure-requests');
      expect(response.headers['strict-transport-security']).toContain('max-age=63072000');
    } else {
      expect(csp).not.toContain('upgrade-insecure-requests');
      expect(response.headers['strict-transport-security']).toBeUndefined();
    }
  });
});
