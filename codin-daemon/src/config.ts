import * as fs from 'node:fs';
import * as path from 'node:path'
import { DIR } from './store.js'

export interface Config {
    server: string;
    apiKey: string;
    name?: string;
}

export const CONFIG_FILE = path.join(DIR, 'config.json')

export function loadConfig(): Config | undefined {
    let c;
    try {
        c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    } catch {
        return undefined;
    }
    if (typeof c.server === 'string' && typeof c.apiKey === 'string') return c;
    console.error(`${CONFIG_FILE} needs "server" and "apiKey"`);
    return undefined;
}

export function saveConfig(c: Config): void {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(c, null, 2) + '\n', {mode: 0o600});
}

