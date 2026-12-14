import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DIR } from './store.js';

const FILE = path.join(DIR, 'device-id');

export function deviceId(): string {
    try {
        const id = fs.readFileSync(FILE, 'utf-8').trim();
        if(id) return id;
    } catch {

    }
    const id = randomUUID();
    fs.mkdirSync(DIR, { recursive: true});
    fs.writeFileSync(FILE, id);
    return id;
}
