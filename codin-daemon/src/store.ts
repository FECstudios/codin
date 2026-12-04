import * as path from "node:path";
import * as os from 'node:os'
import * as fs from 'node:fs'
import { createHash } from "node:crypto";
import { Span } from './spans.js'

export const DIR = path.join(os.homedir(), '.codin');

export function fileFor(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');


    return path.join(DIR, `daemon-${y}-${m}-${d}.jsonl`);
}

export const GENESIS = '0'.repeat(64);

export function sha256(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}

const lastHashes = new Map<string, string>();

function readLastHash(file: string): string {
    let text = '';
    try {
        text = fs.readFileSync(file, 'utf-8');
    } catch {
        return GENESIS;
    }
    const lines = text.split('\n').filter((l) => l.trim());
    if (lines.length === 0) return GENESIS;
    try {
        return JSON.parse(lines[lines.length - 1]).hash ?? GENESIS;
    } catch {
        return GENESIS;
    }
}

export function appendSpan(span: Span): void {
    fs.mkdirSync(DIR, {recursive: true});
    const file = fileFor(new Date(span.start));
    const prev = lastHashes.get(file) ?? readLastHash(file);

    const record = {
        ...span,
        start: Math.round(span.start / 1000),
        end: Math.round(span.end / 1000),
        prev,
    };
    if (record.end <= record.start) return;
    const hash = sha256(JSON.stringify(record));
    fs.appendFileSync(file, JSON.stringify({ ...record, hash }) + '\n', 'utf-8')
    lastHashes.set(file, hash);
}