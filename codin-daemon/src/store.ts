import * as path from "node:path";
import * as os from 'node:os'
import * as fs from 'node:fs'
import { Span } from './spans.js'

const DIR = path.join(os.homedir(), '.codin');

export function fileFor(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');


    return path.join(DIR, `daemon-${y}-${m}-${d}.jsonl`);
}

export function appendSpan(span: Span): void {
    fs.mkdirSync(DIR, { recursive: true });
    const line = JSON.stringify({
        ...span,
        start: Math.round(span.start / 1000),
        end: Math.round(span.end / 1000),
    });
    fs.appendFileSync(fileFor(new Date(span.start)), line + '\n', 'utf8');
}
