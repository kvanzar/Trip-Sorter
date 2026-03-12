chrome.runtime.onInstalled.addListener(() => {
  console.log('Trip Sorter installed');
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Forward from content script → popup
  if (sender.tab) {
    chrome.runtime.sendMessage({ ...msg, _tabId: sender.tab.id }).catch(() => { });
  }
  sendResponse({ ok: true });
  return true;
});