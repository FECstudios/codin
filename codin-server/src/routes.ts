import { IncomingMessage, Server, ServerResponse } from 'node:http'
import { newApiKey, sha256, User, userFromRequest } from './auth.js'
import { db } from './db.js'
import { HttpError, readJSON, send } from './http.js';
import { clientIp, rateLimit } from './limit.js';

const NAME = /^[a-z0-9_-]{3,32}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const GENESIS = '0'.repeat(64);
const CATEGORIES = ['code', 'docs', 'ai', 'testing', 'other'];
const MAX_SPAN_S = 12 * 60 * 60;
const OVERLAP_SLACK_S = 5;
const HOUR = 60 * 60 * 1000
const ALLOW_REGISTER = process.env.ALLOW_REGISTER === '1';
const DEVICE = /^[a-z0-9-]{1,64}$/;

function requireUser(req: IncomingMessage): User {
    const user = userFromRequest(req);
    if (!user) {
        rateLimit(`badkey:${clientIp(req)}`, 20, HOUR)
        throw new HttpError(401, 'missing or wrong API key');
    }
    return user;
}

export async function register(req:IncomingMessage, res: ServerResponse): Promise<void>  {
    if (!ALLOW_REGISTER) throw new HttpError(403, 'registration is closed: log in with Hack Club at /me')
    rateLimit(`register:${clientIp(req)}`, 5, HOUR)
    const body = await readJSON(req) as { name?: unknown };
    const name = typeof body.name === 'string' ? body.name.toLowerCase() : '';
    if (!NAME.test(name)) throw new HttpError(400, 'name: 3-32 chars, a-z 0-9 _-');
    
    const taken = db.prepare('SELECT 1 FROM users WHERE name = ?').get(name);
    if (taken) throw new HttpError(409, 'name taken');

    const apiKey = newApiKey();
    db.prepare('INSERT INTO users (name, key_hash, created) VALUES (?, ?, ?)')
        .run(name, sha256(apiKey), Math.floor(Date.now() / 1000));
    send(res, 201, { name, apiKey })
}

export interface SpanRecord {
    start: number;
    end: number;
    category: string;
    app: string;
    title: string;
    project?: string;
    prev: string;
    hash: string;
}

export function checkSpan(s: SpanRecord, lastHash: string | null, lastEnd: number | null): string | undefined {
    if (typeof s !== 'object' || s === null) return 'span must be an object';
    if (!Number.isInteger(s.start) || !Number.isInteger(s.end)) return 'start/end must be whole seconds';
    if (s.end <= s.start) return 'end must be after starts';
    if (s.end - s.start > MAX_SPAN_S) return 'span longer than 12 h';
    if (s.end > Date.now() / 1000 + 60) return 'span is in the future';
    if (!CATEGORIES.includes(s.category)) return 'unknown category';
    if (typeof s.prev !== 'string' || !HEX64.test(s.prev)) return 'bad prev';
    if (typeof s.hash !== 'string' || !HEX64.test(s.hash)) return 'bad hash';

    // npm run verify
    const { hash, ...rest } = s;
    if (sha256(JSON.stringify(rest)) !== hash) return 'hash does not match content';
    // genesis = the deamon new day file
    if (s.prev !== GENESIS && s.prev !== lastHash) return 'chain broken';
    if (lastEnd !== null && s.start < lastEnd - OVERLAP_SLACK_S) return 'overlaps an earlier span';
    return undefined;
}

export async function uploadSpans(req:IncomingMessage, res: ServerResponse): Promise<void> {
    const user = requireUser(req)
    

    const body = await readJSON(req) as { spans?: unknown; device?: unknown };
    if (!Array.isArray(body.spans)) throw new HttpError(400, 'spans must be an array')
    
    const device = body.device ?? 'default';

    if(typeof device !== 'string' || !DEVICE.test(device)) throw new HttpError(400, 'bad device');

    const known = db.prepare('SELECT last_hash, last_end FROM devices WHERE user_id = ? AND device = ?')
        .get(user.id, device) as { last_hash: string; last_end: number} | undefined;

    let lastHash = known?.last_hash ?? null;
    let lastEnd = known?.last_end ?? null;
    let accepted = 0;
    let duplicates = 0;

    const exists = db.prepare('SELECT 1 FROM spans WHERE user_id = ? AND hash = ?');
    const insert = db.prepare(
        'INSERT INTO spans (user_id, start, end, category, project, hash, prev) VALUES (?, ?, ?, ?, ?, ?, ?)');

    //all or nothin
    db.exec('BEGIN');
    try {
        for (const [i, s] of (body.spans as SpanRecord[]).entries()) {
            if (typeof s?.hash === 'string' && exists.get(user.id, s.hash)) {
                duplicates++;
                continue;
            }
            if (!known && accepted === 0 && typeof s?.prev === 'string' && exists.get(user.id, s.prev)) {
                lastHash = s.prev;
            }
            const error = checkSpan(s, lastHash, lastEnd);
            if (error) throw new HttpError(400, `span ${i}: ${error}`);

            insert.run(user.id, s.start, s.end, s.category, s.project ?? null, s.hash, s.prev);
            lastHash = s.hash;
            lastEnd = s.end;
            accepted++;
        }   
        if(accepted > 0) {
            db.prepare(`
                INSERT INTO devices (user_id, device, last_hash, last_end) VALUES (?, ?, ?, ?)
                ON CONFLICT (user_id, device) DO UPDATE SET last_hash = excluded.last_hash, last_end = excluded.last_end`)
                .run(user.id, device, lastHash, lastEnd)
        }
        db.exec('COMMIT');
    } catch (err) {
        db.exec('ROLLBACK');
        throw err;
    }
    send(res,200, { accepted, duplicates});
}
const SHA = /^([0-9a-f]{40}|[0-9a-f]{64})$/;
const MAX_COMMITS = 500;
const MAX_LINES = 1_000_000;

interface CommitRecord {
    project: string;
    sha: string;
    time: number;
    files: number;
    added: number;
    removed: number;
}

const isCount = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_LINES;

function checkCommit(c: CommitRecord): string | undefined {
    if (typeof c?.project !== 'string') return 'bad project';
    if (c.project.length < 1 || c.project.length > 100) return 'bad project';
    if (typeof c.sha !== 'string' || !SHA.test(c.sha)) return 'bad sha';
    if (!Number.isInteger(c.time) || c.time < 946684800) return 'bad time';
    if (c.time > Date.now() / 1000 + 60) return 'commit is in the future';
    if (!isCount(c.files) || !isCount(c.added) || !isCount(c.removed)) return 'bad files/added/removed';
    return undefined;
}

export async function uploadCommits(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const user = requireUser(req);
    rateLimit(`commits:${user.id}`, 60, HOUR);

    const body = await readJSON(req) as { commits?: unknown};
    if (!Array.isArray(body.commits)) throw new HttpError(400, 'commits must be an array');
    if (body.commits.length > MAX_COMMITS) {
        throw new HttpError(400, `at most ${MAX_COMMITS} commits per request`);
    }

    const insert = db.prepare(`
            INSERT OR IGNORE INTO commits (user_id, project, sha, time, files, added, removed)
            VALUES (?, ?, ?, ?, ?, ?, ?)`);
    let accepted = 0;
    let duplicates = 0;

    db.exec('BEGIN');
    try {
        for (const [i, c] of (body.commits as CommitRecord[]).entries()) {
            const error = checkCommit(c);
            if (error) throw new HttpError(400, `commit ${i}: ${error}`);
            const r = insert.run(user.id, c.project, c.sha, c.time, c.files, c.added, c.removed);
            if (r.changes) accepted++;
            else duplicates++;
        }
        db.exec('COMMIT');
    } catch (err) {
        db.exec('ROLLBACK');
        throw err;
    }
    send(res, 200, {accepted, duplicates});
}

export function tzOffset(tz: string | null, at = Date.now()): number {
    let parts;
    try {
        parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz ?? 'UTC', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',}).formatToParts(at);
    } catch {
        return 0;
    }
    const p = Object.fromEntries(parts.map((x) => [x.type, Number(x.value)]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at) / 60000) * 60;
}

function midnight(now: number, off: number): number {
    return now - ((now + off) % 86400);
}
export function profile(res: ServerResponse, name: string, tz: string | null): void {
    const user = db.prepare('SELECT id, name, created, hc_status FROM users WHERE name = ?').get(name.toLowerCase()) as
        { id: number; name: string; created: number; hc_status: string | null } | undefined;
    if(!user) throw new HttpError(404, 'no such user');

    const now = Math.floor(Date.now() / 1000);
    const off = tzOffset(tz);
    const todayStart = midnight(now, off)
    const weekStart = todayStart - 6 * 86400;

    const totals = (from: number) => {
        const rows = db.prepare(`
            SELECT category, project, SUM(end - start) AS secs
            FROM spans WHERE user_id = ? AND start >= ?
            GROUP BY category, project`).all(user.id, from) as
            {category:string; project: string | null; secs: number}[];
        const byCategory: Record<string, number> = {};
        const byProject: Record<string, number> = {};
        let totalSeconds = 0;
        for (const r of rows) {
            byCategory[r.category] = (byCategory[r.category] ?? 0) + r.secs;
            const p = r.project ?? '(no project)';
            byProject[p] = (byProject[p] ?? 0) + r.secs;
            totalSeconds += r.secs;
        }
        return { totalSeconds, byCategory, byProject };
    };

    const rows = db.prepare(`
        SELECT (start + CAST(? AS INTEGER)) / 86400 AS day, SUM(end - start) AS secs,
            SUM(CASE WHEN category = 'ai' THEN end - start ELSE 0 END) AS ai
        FROM spans WHERE user_id = ? AND start >= ?
        GROUP BY day`).all(off, user.id, weekStart) as {day: number; secs: number; ai: number}[];
    const days = [];
    const firstDay = (weekStart + off) / 86400;
    for (let d = firstDay; d <= firstDay + 6; d++) {
        const r = rows.find((row) => row.day === d);
        days.push({
            date: new Date(d * 86400 * 1000).toISOString().slice(0, 10),
            seconds: r?.secs ?? 0,
            aiSeconds: r?.ai ?? 0,
            commits: 0,
        });
    }
    
    const commitRows = db.prepare(`
    SELECT project, (time + CAST(? AS INTEGER)) / 86400 AS day, COUNT(*) AS n, SUM(added) AS added, SUM(removed) AS removed
    FROM commits WHERE user_id = ? AND time >= ?
    GROUP BY project, day`).all(off, user.id, weekStart) as
    { project: string; day: number; n: number; added: number; removed: number}[]
const commits = { total: 0, added: 0, removed: 0,
    byProject: {} as Record<string, { commits: number; added: number; removed: number}>}
for (const r of commitRows) {
    const p = (commits.byProject[r.project] ??= { commits: 0, added: 0, removed: 0})
    p.commits += r.n;
    p.added += r.added;
    p.removed += r.removed;
    commits.total += r.n;
    commits.added += r.added;
    commits.removed += r.removed;
    const day = days[r.day - firstDay];
    if (day) day.commits += r.n;
    }

    send(res, 200, {
        name: user.name,
        since: new Date(user.created * 1000).toISOString().slice(0, 10),
        verified: user.hc_status === 'verified',
        today: totals(todayStart),
        last7days: totals(weekStart),
        days,
        commits,
    });
}

export function leaderboard(res: ServerResponse, tz: string | null): void {
    const now = Math.floor(Date.now() / 1000);
    const off = tzOffset(tz);
    const since = midnight(now, off) - 6 * 86400;

    const rows = db.prepare(`
        SELECT u.name, u.hc_status, SUM(s.end - s.start) AS secs,
            SUM(CASE WHEN s.category = 'ai' THEN s.end - s.start ELSE 0 END) AS ai
        FROM spans s JOIN users u ON u.id = s.user_id
        WHERE s.start >= ?
        GROUP BY u.id
        ORDER BY secs DESC
        LIMIT 50`).all(since) as { name: string; hc_status: string | null; secs: number; ai: number;}[];

    send(res, 200, {
        since: new Date((since + off) * 1000).toISOString().slice(0, 10),
        users: rows.map((r, i) => ({
            rank: i+1,
            name: r.name,
            verified: r.hc_status === 'verified',
            seconds: r.secs,
            aiSeconds: r.ai,
        }))
    })
    }

    
export function whoami(req: IncomingMessage, res: ServerResponse): void {
    const user = requireUser(req)
    send(res, 200, { name: user.name })
}


export function rotateKey(req: IncomingMessage, res: ServerResponse): void {
    const user = requireUser(req);
    rateLimit(`rotate:${user.id}`, 5, HOUR)
    const apiKey = newApiKey();
    db.prepare('UPDATE users SET key_hash = ? WHERE id = ?').run(sha256(apiKey), user.id);
    send(res, 200, { name: user.name, apiKey });
}

export async function deleteAccount(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const user = requireUser(req);
    const body = await readJSON(req) as { confirm?: unknown };
    if (body.confirm !== user.name) {
        throw new HttpError(400, `send {"confirm": "${user.name}"} to delete`)
    }
    db.exec('BEGIN');
    try {
        const spans = db.prepare('DELETE FROM spans WHERE user_id = ?').run(user.id);
        const commits = db.prepare('DELETE FROM commits WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM devices WHERE user_id = ?').run(user.id)
        db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
        db.exec('COMMIT');
        send(res, 200, {deleted: user.name, spans: Number(spans.changes), commits: Number(commits.changes)});
    } catch (err) {
        db.exec('ROLLBACK');
        throw err;
    }
}