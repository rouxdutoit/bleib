chrome.scripting.getRegisteredContentScripts().then(scripts => {
  history.replaceState({}, '', '?fixture=' + (scripts.some(script => script.id === 'bleib-providers') ? 'registered' : 'failed'));
});
