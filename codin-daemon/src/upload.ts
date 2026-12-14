import * as fs from 'node:fs';
import * as path from 'node:path';
import { DIR } from './store.js'
import { Config, loadConfig } from './config.js'
import { deviceId } from './device.js';

const EVERY_MS = 5 * 60 * 1000
const MAX_WAIT_MS = 60 * 60 * 1000;
const BATCH = 500;
export const STATE_FILE = path.join(DIR, 'upload-state.json');
const DAY_FILE = /^daemon-\d{4}-\d{2}-\d{2}\.jsonl$/;

interface State {
    file: string;
    hash: string;
}

interface Pending {
    file: string;
    record: { hash: string };
}

export const uploadStatus = { lastOk: '', sent: 0, pending: 0, error: ''};

function readState(): State {
    try {
        return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8'))
    } catch {
        return { file: '', hash: ''};
    }
}

function saveState(s: State): void {
    fs.writeFileSync(STATE_FILE + '.tmp', JSON.stringify(s));
    fs.renameSync(STATE_FILE + '.tmp', STATE_FILE);
}

function chainedRecords(file: string): { hash: string }[] {
    const out = [];
    for (const line of fs.readFileSync(path.join(DIR, file), 'utf-8').split('\n')) {
        if (!line.trim()) continue;
        try {
            const r = JSON.parse(line);
            if (typeof r.hash === 'string') out.push(r)
        } catch {
            // skip
        }
    }
    return out;
}

export function pendingSpans(state: State): Pending[] {
    const files = fs.readdirSync(DIR).filter((f) => DAY_FILE.test(f)).sort();
    const out: Pending[] = []
    for (const file of files) {
        if (file < state.file) continue;
        let records = chainedRecords(file);
        if (file === state.file) {
            const i = records.findIndex((r) => r.hash === state.hash);
            records = records.slice(i + 1);
        }
        for (const record of records) out.push({ file, record });
    }
    return out;
}

export async function uploadOnce(config:Config): Promise<number> {
    const pending = pendingSpans(readState());
    uploadStatus.pending = pending.length;
    let sent = 0;

    for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const res = await fetch(new URL('/api/spans', config.server), {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}`},
        body: JSON.stringify({device: deviceId(), spans: batch.map((p) => p.record)}),
        signal: AbortSignal.timeout(30_000),
    })
    const body = await res.json().catch(() => ({})) as { accepted?: number; error?: string};
    if (!res.ok) throw new Error(`server said ${res.status}: ${body.error ?? 'no message'}`);
    const last = batch[batch.length - 1];
    saveState({ file: last.file, hash: last.record.hash });
    sent += body.accepted ?? 0;
    uploadStatus.pending -= batch.length
    }
    return sent;
}

export function startUploader(): void {
    const config = loadConfig();
    if (!config) {
        console.log('upload: off (no ~/.codin/config.json, run: npm run register -- <name>)');
        return;
    }
    console.log(`upload: on, to ${config.server}`);

    let failures = 0;
    const run = async () => {
        try {
            const sent = await uploadOnce(config);
            if (sent) console.log(`     uploader: ${sent} spans`);
            uploadStatus.sent += sent;
            uploadStatus.lastOk = new Date().toISOString();
            uploadStatus.error = '';
            failures = 0;
        } catch (err) {
            failures++;
            uploadStatus.error = (err as Error).message;
            console.error(`upload failed (${failures}x): ${(err as Error).message}`);

        }
        setTimeout(run, Math.min(EVERY_MS * 2 ** failures, MAX_WAIT_MS));
    }
    setTimeout(run, 10_000);
}