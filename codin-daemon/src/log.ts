import * as fs from 'node:fs';
import * as path from 'node:path'
import { DIR } from './store.js'

export const LOG_FILE = path.join(DIR, 'daemon.log');
const MAX_BYTES = 1_000_000

let out: fs.WriteStream;

function open(): void {
    try {
        if (fs.statSync(LOG_FILE).size > MAX_BYTES) fs.renameSync(LOG_FILE, LOG_FILE + '.old');
    } catch {

    }
    out = fs.createWriteStream(LOG_FILE, { flags: 'a'})
}

export function logToFile(): void {
    fs.mkdirSync(DIR, { recursive: true });
    open();
    const write = (chunk: string | Uint8Array) => out.write(chunk);
    process.stdout.write =  write as typeof process.stdout.write;
    process.stderr.write = write as typeof process.stderr.write;
    setInterval(() => {
        out.end();
        open();
    }, 60 * 60 * 1000).unref();
}