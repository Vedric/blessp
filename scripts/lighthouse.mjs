// Measure the compiled app with its real API and isolated seeded database.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { saveTrace, saveDevtoolsLog } from 'lighthouse/core/lib/asset-saver.js';
const require = createRequire(import.meta.url);
const { measure } = require('./lighthouse-trace.cjs');
const { chromium } = require('../client/node_modules/@playwright/test');
const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'artifacts/lighthouse');
fs.mkdirSync(output, { recursive: true });
if (process.env.NODE_ENV !== 'test') throw new Error('Run through scripts/test-env.cjs.');
fs.rmSync(path.join(output, 'summary.json'), { force: true });
const log = fs.openSync(path.join(output, 'server.log'), 'w');
const server = spawn(process.execPath, ['scripts/start-e2e.cjs'], { cwd: root, env: process.env, stdio: ['ignore', log, log] });
async function waitForDebugPort(profile) {
  // Playwright can connect through its pipe before Chromium writes the port.
  const file = path.join(profile, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const [port, endpoint] = (await fs.promises.readFile(file, 'utf8')).split(/\r?\n/);
      if (endpoint?.startsWith('/devtools/browser/') && Number(port) > 0) return Number(port);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await delay(50);
  }
  throw new Error('Chromium did not publish its DevTools port within five seconds.');
}
async function auditRoute(url, mobile, key) {
  // Give each measurement its own browser process and profile: trace recording,
  // renderer state and caches must not leak from the previous route.
  const chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'blessp-lighthouse-'));
  let chrome;
  try {
    // Launch through Playwright; chrome-launcher otherwise converts Linux
    // profile paths to Windows paths under WSL.
    chrome = await chromium.launchPersistentContext(chromeProfile, { headless: true, executablePath: process.env.CHROME_PATH || chromium.executablePath(), args: ['--remote-debugging-port=0', '--no-sandbox', '--disable-dev-shm-usage'] });
    const debugPort = await waitForDebugPort(chromeProfile);
    const options = { port: debugPort, output: ['html', 'json'], logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] };
    const result = await lighthouse(url, options, mobile ? undefined : desktopConfig);
    if (!result) throw new Error(`Lighthouse returned no result for ${key}`);
    // Keep failed recordings too. Throwing before saving erased the evidence
    // needed to diagnose the CI's NO_NAVSTART instrumentation failure.
    fs.writeFileSync(path.join(output, `${key}.html`), result.report[0]);
    fs.writeFileSync(path.join(output, `${key}.json`), result.report[1]);
    if (result.artifacts.Trace) await saveTrace(result.artifacts.Trace, path.join(output, `${key}.trace.json`));
    if (result.artifacts.DevtoolsLog) await saveDevtoolsLog(result.artifacts.DevtoolsLog, path.join(output, `${key}.devtoolslog.json`));
    return result;
  } finally {
    try { await chrome?.close(); } finally { fs.rmSync(chromeProfile, { recursive: true, force: true }); }
  }
}
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error('Isolated server failed; see server.log');
    try { const response = await fetch('http://127.0.0.1:3107/health/ready'); ready = response.ok; } catch { /* Booting */ }
    if (ready) break;
    await delay(500);
  }
  if (!ready) throw new Error('Isolated server readiness timeout');
  const results = [];
  for (const [route, mobile] of [['/', false], ['/shop', false], ['/signin', false], ['/', true]]) {
    const key = `${route === '/' ? 'home' : route.slice(1)}-${mobile ? 'mobile' : 'desktop'}`;
    const url = 'http://127.0.0.1:3107' + route;
    const result = await measure(url, () => auditRoute(url, mobile, key), () => {
      console.warn('Incomplete Chromium trace for ' + key + ' (NO_NAVSTART). Keeping it and recording once more.');
      for (const suffix of ['html', 'json', 'trace.json', 'devtoolslog.json']) {
        fs.renameSync(path.join(output, key + '.' + suffix), path.join(output, key + '.incomplete.' + suffix));
      }
    });
    const scores = Object.fromEntries(Object.entries(result.lhr.categories).map(([name, value]) => [name, Math.round(value.score * 100)]));
    const row = { page: key, ...scores, lcpMs: Math.round(result.lhr.audits['largest-contentful-paint'].numericValue), cls: result.lhr.audits['cumulative-layout-shift'].numericValue };
    results.push(row); console.log(JSON.stringify(row));
  }
  fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(results, null, 2));
  // Lab performance is recorded, not sold as a stable SLA. Functional a11y
  // Sign-in intentionally serves noindex; its SEO score is recorded only.
  // gates live in Playwright; these category budgets supplement those tests.
  if (results.some(r => r.accessibility < 90 || r['best-practices'] < 90 || (!r.page.startsWith('signin-') && r.seo < 85))) throw new Error('Lighthouse category budget failed; inspect the HTML artifacts.');
} finally {
  const stopped = new Promise(resolve => server.once('exit', resolve));
  server.kill('SIGTERM');
  await Promise.race([stopped, delay(3000)]);
  if (server.exitCode === null) server.kill('SIGKILL');
  fs.closeSync(log);
}
