// Chromium sometimes records only the blank document's navigationStart.
// Only repeat that measurement if the requested main document finished.
function missingNavigationMarker(url, { lhr, artifacts }) {
  if (lhr.runtimeError?.code !== 'NO_NAVSTART' || lhr.requestedUrl !== url || lhr.finalDisplayedUrl !== url) return false;
  const log = artifacts?.DevtoolsLog ?? [];
  const events = artifacts?.Trace?.traceEvents ?? [];
  if (log.some(({ method, params }) => method === 'Network.loadingFailed' ||
    (method === 'Network.responseReceived' && params.response.status >= 400 &&
      !(params.response.status === 401 && params.response.url === new URL('/api/v1/auth/refresh', url).href)))) return false;
  const documents = log.filter(({ method, params }) => method === 'Network.responseReceived' && params.type === 'Document');
  if (documents.length !== 1) return false;
  const { requestId, frameId, response } = documents[0].params;
  if (!frameId || !requestId || response.status !== 200 || response.url !== url) return false;
  if (!log.some(e => e.method === 'Network.loadingFinished' && e.params.requestId === requestId)) return false;
  const starts = events.filter(e => e.name === 'navigationStart' && e.args?.frame === frameId);
  return starts.length === 1 && starts[0].args.data?.documentLoaderURL === '' &&
    events.some(e => e.name === 'FrameCommittedInBrowser' && e.args?.data?.frame === frameId &&
      e.args.data.isOutermostMainFrame && e.args.data.url === url);
}

async function measure(url, record, archive) {
  let result = await record();
  if (missingNavigationMarker(url, result)) {
    await archive();
    result = await record();
  }
  const error = result.lhr.runtimeError;
  if (error) throw new Error('Lighthouse failed for ' + url + ' (' + error.code + ') ' + error.message);
  return result;
}

module.exports = { measure };
