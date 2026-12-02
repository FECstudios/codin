const DAEMON = 'http://127.0.0.1:5917/event';

function cleanUrl(url) {
    try {
        const u = new URL(url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
        return u.origin + u.pathname;
        } catch {
            return undefined;
        }
}

async function send(type, rawUrl) {
    const url = cleanUrl(rawUrl);
    if (!url) return;
    try {
        await fetch(DAEMON, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json'},
            body: JSON.stringify({source: 'browser', type, url}),
        });
    } catch {
            // daemon not running :(
    }
}

// tab switch
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    const tab = await chrome.tabs.get(tabId)
    send('tab', tab.url);
})

// new page
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.url && tab.active) send('tab', change.url);
});

// heartbeat
chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg?.type === 'active' && sender.tab?.active) send('active', sender.tab.url);
});
