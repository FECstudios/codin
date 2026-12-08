import { randomBytes } from "node:crypto";
import { IncomingMessage, ServerResponse } from "node:http";
import { sha256 } from "./auth.js";
import { db } from "./db.js";

const SESSION_S = 30 * 24 * 60 * 60
const SECURE = (process.env.PUBLIC_URL ?? '').startsWith("https://") ? '; Secure' : '';
export interface Session {
    hc_id: string;
    hc_status: string;
}

export function readCookies(req: IncomingMessage): Record<string, string> {
    const out: Record<string, string> = {};
    for (const part of (req.headers.cookie ?? '').split(';')) {
        const i = part.indexOf('=');
        if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
}

export function cookie(name: string, value: string, maxAgeS: number): string {
    const encoded = encodeURIComponent(value);
    return `${name}=${encoded}; Path=/; Max-age=${maxAgeS}; HttpOnly; SameSite=Lax${SECURE}`;
}

export function createSession(res: ServerResponse, s: Session): void {
    const token = randomBytes(32).toString('hex');
    const expires = Math.floor(Date.now() / 1000) + SESSION_S;
    db.prepare('INSERT INTO sessions (token_hash, hc_id, hc_status, expires) VALUES (?, ?, ?, ?)')
        .run(sha256(token), s.hc_id, s.hc_status, expires);
    res.appendHeader('Set-Cookie', cookie('codin_session', token, SESSION_S));
}

export function sessionFromRequest(req: IncomingMessage): Session | undefined {
    const token = readCookies(req).codin_session;
    if (!token) return undefined;
    const row = db.prepare('SELECT hc_id, hc_status, expires FROM sessions WHERE token_hash = ?')
        .get(sha256(token)) as (Session & {expires: number}) | undefined;
    if (!row || row.expires < Date.now() / 1000) return undefined;
    return { hc_id: row.hc_id, hc_status: row.hc_status};
}

export function endSession(req: IncomingMessage, res: ServerResponse): void {
    const token = readCookies(req).codin_session
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    res.appendHeader('Set-Cookie', cookie('codin_session', '', 0));
}

setInterval(() => {
    db.prepare('DELETE FROM sessions WHERE expires < ?').run(Math.floor(Date.now() / 1000 ));
}, 60 * 60 * 1000).unref();


