import request from 'supertest';
import { app, setupTestDatabase, teardownTestDatabase } from '../helpers/test.setup';
import { registerTestUser } from '../helpers/auth.helper';

// Enable the actual in-memory middleware for this suite only. The app, mail
// queue and database stay isolated in their usual test configuration.
jest.mock('../../src/core/middleware/rate.limit', () => {
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'development';
    return jest.requireActual('../../src/core/middleware/rate.limit');
  } finally { process.env.NODE_ENV = previous; }
});

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);

async function reachNewsletterLimit() {
  const signup = () => request(app).post('/api/v1/newsletter/subscribe')
    .send({ email: 'newsletter@example.com', consent: true });
  for (let i = 0; i < 10; i++) await signup().expect(202);
  await signup().expect(429);
}

// The whole journey shares one IP and the same quota window.
it('isolates newsletter, page loads and cookie rotations from sign-in attempts', async () => {
  const refresh = () => request(app).post('/api/v1/auth/refresh');
  // Each document, including the registration and verification pages, checks the session.
  for (let i = 0; i < 12; i++) await refresh().expect(401);
  await reachNewsletterLimit();
  const user = await registerTestUser();
  const auth = { Authorization: 'Bearer ' + user.accessToken };
  for (let i = 0; i < 12; i++) await request(app).get('/api/v1/auth/mfa/status').set(auth).expect(200);
  await request(app).get('/api/v1/auth/mfa/status').expect(401);
  const reminder = await request(app).post('/api/v1/auth/mfa/refuse').set(auth);
  expect(reminder.status).toBe(200);
  expect(reminder.get('RateLimit-Remaining')).toBe('9');
  let cookie = 'refreshToken=' + user.refreshToken;
  for (let i = 0; i < 12; i++) {
    const response = await refresh().set('Cookie', cookie).expect(200);
    expect(Object.keys(response.body.data.tokens)).toEqual(['accessToken']);
    const rotated = response.get('Set-Cookie')?.find(header => header.startsWith('refreshToken='));
    expect(rotated).toMatch(/HttpOnly/);
    expect(rotated).toMatch(/SameSite=Strict/);
    const next = rotated!.split(';')[0];
    expect(next).not.toBe(cookie);
    cookie = next;
  }
  await request(app).post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);

  // The missing-cookie branch must not count as a failed rotation. The first
  // ten requests using a revoked cookie are denied, then the quota applies.
  for (let i = 0; i < 10; i++) await refresh().set('Cookie', cookie).expect(401);
  const denied = await refresh().set('Cookie', cookie).expect(429);
  expect(Number(denied.get('Retry-After'))).toBeGreaterThan(0);
  await refresh().expect(401);

  // Registration, verification and login consumed three attempts. A failed
  // renewal must not prevent the owner from starting another session.
  const login = await request(app).post('/api/v1/auth/login')
    .send({ email: user.email, password: 'TestPassword1' }).expect(200);
  expect(login.get('RateLimit-Remaining')).toBe('6');
  const current = login.get('Set-Cookie')!.find(header => header.startsWith('refreshToken='))!.split(';')[0];
  const renewal = await refresh().set('Cookie', current).expect(200);
  const active = renewal.get('Set-Cookie')!.find(header => header.startsWith('refreshToken='))!.split(';')[0];
  for (let i = 0; i < 10; i++) await refresh().set('Cookie', 'refreshToken=invalid').expect(401);
  await refresh().set('Cookie', 'refreshToken=invalid').expect(429);
  await refresh().expect(401);
  // The six remaining attempts are still bounded. Subsequent requests
  // cannot block a different operation on the current session.
  const register = () => request(app).post('/api/v1/auth/register')
    .send({ email: user.email, firstName: 'Test', lastName: 'User', password: 'TestPassword1' });
  for (let i = 0; i < 6; i++) await register().expect(202);
  await register().expect(429);
  await refresh().set('Cookie', active).expect(200);
  await refresh().expect(401);
  await request(app).get('/health/ready').expect(200);
});
