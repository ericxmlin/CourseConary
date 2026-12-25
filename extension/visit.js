// Navigation is the entire signal. Only the service worker sees the paired routes.
chrome.runtime.sendMessage({ action: 'visit' }).catch(() => {})
