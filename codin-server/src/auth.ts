import { createHash, randomBytes } from "node:crypto";
import { db } from "./db.js";
import { IncomingMessage } from "node:http";

export function sha256(text: string): string {
    return createHash('sha256').update(text).digest('hex');
}

export function newApiKey(): string {
    return 'codin_' + randomBytes(24).toString('hex');
}

export interface User {
    id: number;
    name: string;
    last_hash: string | null;
    last_end: number | null;
}

export function userFromRequest(req: IncomingMessage): User | undefined {
    const header = req.headers.authorization ?? '';
    const match = /^Bearer (codin_[0-9a-f]{48})$/.exec(header);
    if(!match) return undefined;

    const row = db.prepare('SELECT id, name, last_hash, last_end FROM users WHERE key_hash = ?')
        .get(sha256(match[1]));
    return row as User | undefined;
}