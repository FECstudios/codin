// runs inside every page
// is used for heartbeats

const SIGNAL_MS = 10 * 1000
let active = false;

for (const event of ['scroll', 'wheel', 'keydown', 'mousedown', 'mousemove']) {
    addEventListener(event, () => { active = true; }, { passive: true, capture: true});
}

setInterval(() => {
    if (!active || document.hidden) return;
    active = false;
    try {
        chrome.runtime.sendMessage({ type: 'active' }).catch(() => {});
    } catch {
        // uh oh
    }
}, SIGNAL_MS);