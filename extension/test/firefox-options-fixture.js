chrome.runtime.sendMessage({ action: 'consent-accept' }, result => {
  history.replaceState({}, '', '?fixture=' + encodeURIComponent(result?.state ?? 'failed'));
});
