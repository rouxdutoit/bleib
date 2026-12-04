// The temporary addon's frame asks its background fixture to authorize this tab.
const port = chrome.runtime.connect({ name: 'bleib-fixture-switch' });
port.onMessage.addListener(result => { document.body.dataset.result = result; });
