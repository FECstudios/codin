
import { classify } from "./classify.js";
import { SpanTracker } from "./spans.js";
import { appendSpan } from "./store.js";
import { pickBackend } from "./window.js";
import { startServer } from "./server.js";
import { summarize } from "./summary.js";

const POLL_MS = 5000;
const BROWSER_URL_MS = 10 * 60 * 1000;
const BROWSERS = /firefox|chrom|brave|edge|vivaldi|opera|librewolf|zen/i;
const getWindow = pickBackend();
let last = '';

let browser = { url: '', time: 0 }

const spans = new SpanTracker((span) => {
    appendSpan(span);
    const secs = Math.round((span.end - span.start) / 1000);
    console.log(`   counted: ${span.category} ${secs} seconds`)
});

async function tick(): Promise<void> {
    try {
        const w = await getWindow();
        if (!w) {
            spans.close();
            return;
        }
        if (BROWSERS.test(w.app) && Date.now() - browser.time < BROWSER_URL_MS) {
            w.url = browser.url
        }
        const category = classify(w);
        spans.update(w, category)

        const line = `${category.padEnd(8)} ${w.app} | ${w.title}`;
        if (line === last) return;
        last = line;
        console.log(`${new Date().toLocaleTimeString()} ${line}`);
    } catch (err) {
        console.error("ERROR:", (err as Error).message);
    }
}

console.log("CODIN Deamon has started! ctrl - c to close")
setInterval(tick, POLL_MS);
tick();

const lastSeen: Record<string, number> = {};

startServer(
    (e) => {
        lastSeen[e.source] = e.time;
        if (e.source === 'browser' && e.url) browser = {url: e.url, time: e.time};
        console.log(`   happening: ${e.source} ${e.type}${e.project ? ' ' + e.project : ''}`);
    },
    () => ({ ...summarize(new Date(), spans.open), lastSeen }),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
        spans.close();
        process.exit();
    });
}