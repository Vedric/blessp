const test = require('node:test');
const assert = require('node:assert/strict');
const { measure } = require('../lighthouse-trace.cjs');

const url = 'http://127.0.0.1:3107/shop';
function incomplete() {
  const requestId = 'document';
  const frameId = 'main';
  return {
    lhr: { requestedUrl: url, finalDisplayedUrl: url, runtimeError: { code: 'NO_NAVSTART', message: 'missing marker' } },
    artifacts: {
      DevtoolsLog: [
        { method: 'Network.responseReceived', params: { type: 'Document', requestId, frameId, response: { url, status: 200 } } },
        { method: 'Network.loadingFinished', params: { requestId } },
      ],
      Trace: { traceEvents: [
        { name: 'navigationStart', args: { frame: frameId, data: { documentLoaderURL: '' } } },
        { name: 'FrameCommittedInBrowser', args: { data: { frame: frameId, url, isOutermostMainFrame: true } } },
      ] },
    },
  };
}

test('re-records an incomplete trace once and keeps its original evidence', async () => {
  const calls = [];
  const completed = { lhr: { categories: { performance: { score: 0.1 } } } };
  const result = await measure(url, async () => {
    calls.push('measure');
    return calls.length === 1 ? incomplete() : completed;
  }, () => calls.push('archive'));
  assert.equal(result, completed);
  assert.deepEqual(calls, ['measure', 'archive', 'measure']);
});

test('a second incomplete trace fails the run', async () => {
  let attempts = 0;
  await assert.rejects(measure(url, async () => { attempts++; return incomplete(); }, () => {}), /NO_NAVSTART/);
  assert.equal(attempts, 2);
});

test('keeps low scores without another measurement', async () => {
  let attempts = 0;
  const result = await measure(url, async () => {
    attempts++;
    return { lhr: { categories: { accessibility: { score: 0.1 } } } };
  }, assert.fail);
  assert.equal(attempts, 1);
  assert.equal(result.lhr.categories.accessibility.score, 0.1);
});

for (const [name, change] of Object.entries({
  'other runtime error': r => { r.lhr.runtimeError.code = 'NO_FCP'; },
  'wrong route': r => { r.lhr.finalDisplayedUrl += '/other'; },
  'failed document': r => { r.artifacts.DevtoolsLog[0].params.response.status = 503; },
  'request interrupted': r => { r.artifacts.DevtoolsLog.pop(); },
  'recorded URL': r => { r.artifacts.Trace.traceEvents[0].args.data.documentLoaderURL = url; },
  'missing trace': r => { delete r.artifacts.Trace; },
  'different frame': r => { r.artifacts.Trace.traceEvents[1].args.data.frame = 'other'; },
  'failed API': r => { r.artifacts.DevtoolsLog.push({ method: 'Network.responseReceived', params: { type: 'Fetch', response: { status: 500 } } }); },
  'failed asset': r => { r.artifacts.DevtoolsLog.push({ method: 'Network.loadingFailed' }); },
})) {
  test('does not re-record on ' + name, async () => {
    const report = incomplete();
    change(report);
    let attempts = 0;
    await assert.rejects(measure(url, async () => { attempts++; return report; }, assert.fail), /missing marker/);
    assert.equal(attempts, 1);
  });
}
