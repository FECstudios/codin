
import { classify, IDLE_SECONDS } from "./classify.js";
import { SpanTracker } from "./spans.js";
import { appendSpan } from "./store.js";
import { pickBackend } from "./window.js";
import { startServer } from "./server.js";
import { summarize } from "./summary.js";
import {  startUploader, uploadStatus } from "./upload.js";
import { addRepo, startCommitUploader } from "./commits.js";
import { logToFile } from "./log.js";


if(process.argv.includes('--background')) logToFile();

const POLL_MS = 5000;
const BROWSER_URL_MS = 10 * 60 * 1000;
const BROWSERS = /firefox|chrom|brave|edge|vivaldi|opera|librewolf|zen/i;
const PROJECT_MS = 30 * 60 * 1000
const getWindow = pickBackend();
let last = '';

let browser = { url: '', time: 0 }
let editor = { project: '', time: 0 };

let lastActive = Date.now();
let lastWindow = ''
let idle = false;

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
        const windowKey = `${w.app}|${w.title}`;
        if (windowKey !== lastWindow) {
            lastWindow = windowKey;
            lastActive = Date.now();
        }

        if (BROWSERS.test(w.app) && Date.now() - browser.time < BROWSER_URL_MS) {
            w.url = browser.url
        }
        const category = classify(w);
        const project = Date.now() - editor.time < PROJECT_MS ? editor.project : undefined;
        
        const idleFor = Date.now() - lastActive;
        if(idleFor > IDLE_SECONDS[category] * 1000) {
            if(!idle) console.log(`${new Date().toLocaleTimeString()} idle (${category}, nothing for ${Math.round(idleFor / 1000)} s)`);
            idle = true;
            last = '';
            spans.close(lastActive); // idle minutes not counted
            return;
        }

        idle = false

        spans.update(w, category, project)

        const line = `${category.padEnd(8)} ${(project ?? '-').padEnd(12)} ${w.app} | ${w.title}`;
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
        lastActive = e.time
        if (e.source === 'browser' && e.url) browser = {url: e.url, time: e.time};
        if (e.source ==='vscode' && e.project) editor = { project: e.project, time: e.time };
        if (e.source === 'vscode' && e.repo) addRepo(e.repo);
        console.log(`   happening: ${e.source} ${e.type}${e.project ? ' ' + e.project : ''}`);
    },
    () => ({ ...summarize(new Date(), spans.open), lastSeen, upload: uploadStatus }),
);

startUploader();
startCommitUploader();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
        spans.close();
        process.exit();
    });
}