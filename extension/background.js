chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove(`attached:${tabId}`);
});
