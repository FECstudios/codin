import { IncomingMessage, ServerResponse } from "node:http";
import { newApiKey, sha256, userFromRequest } from "./auth.js";
import { db } from "./db.js";
import { HttpError, readJSON, send } from "./http.js";
import { Session, endSession, sessionFromRequest } from "./session.js";

const NAME = /^[a-z0-9_-]{3,32}$/;

interface Account {
    id: number;
    name: string;
}

function requireSession(req: IncomingMessage): Session {
    const s = sessionFromRequest(req);
    if (!s) throw new HttpError(401, 'not logged in');
    return s;
}

function accountOf(s: Session): Account | undefined {
    return db.prepare('SELECT id, name FROM users WHERE hc_id = ?').get(s.hc_id) as Account | undefined;
}

export function me(req: IncomingMessage, res: ServerResponse): void {
    const s = sessionFromRequest(req);
    if (!s) return send(res, 200, { loggedIn: false });
    const account = accountOf(s);
    if (account) {
        db.prepare('UPDATE users SET hc_status = ? WHERE id = ?').run(s.hc_status, account.id);
    }
    send(res, 200, { loggedIn: true, hcStatus: s.hc_status, name: account?.name ?? null});
}

export async function createAccount(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const s = requireSession(req);
    if (accountOf(s)) throw new HttpError(409, 'you already have an account');
    const body = await readJSON(req) as { name?: unknown }
    const name = typeof body.name === 'string' ? body.name.toLowerCase() : '';
    if (!NAME.test(name)) throw new HttpError(400, 'name: 3-32 chars, a-z 0-9 _-');
    const taken = db.prepare('SELECT 1 FROM users WHERE name = ?').get(name);
    if (taken) throw new HttpError(409, 'name taken');

    const apiKey = newApiKey();
    db.prepare('INSERT INTO users (name, key_hash, created, hc_id, hc_status) VALUES (?, ?, ?, ?, ?)')
        .run(name, sha256(apiKey), Math.floor(Date.now() / 1000), s.hc_id, s.hc_status);
    send(res, 201, { name, apiKey });
}

export function linkAccount(req: IncomingMessage, res: ServerResponse): void {
    const s = requireSession(req);
    if (accountOf(s)) throw new HttpError(409, 'you already have an account');
    const user = userFromRequest(req);
    if (!user) throw new HttpError(401, 'wrong API key')
    const linked = db.prepare('SELECT hc_id FROM users WHERE id = ?').get(user.id) as {hc_id: string | null} ;
    if (linked.hc_id) throw new HttpError(409, 'That account is linked to another HACK CLUB account')
    db.prepare('UPDATE users SET hc_id = ?, hc_status = ? WHERE id = ?')
        .run(s.hc_id, s.hc_status, user.id);
    send(res,200, { name: user.name })
}

export function newKey(req: IncomingMessage, res: ServerResponse): void {
    const account = accountOf(requireSession(req));
    if (!account) throw new HttpError(404, 'no account yet');
    const apiKey = newApiKey();
    db.prepare('UPDATE users SET key_hash = ? WHERE id = ?').run(sha256(apiKey), account.id);
    send(res,200, {name: account.name, apiKey});
}

export function logout(req: IncomingMessage, res: ServerResponse): void {
    endSession(req, res);
    send(res, 200, { ok: true });
}