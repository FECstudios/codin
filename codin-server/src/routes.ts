import { IncomingMessage, ServerResponse } from 'node:http'
import { newApiKey, sha256, userFromRequest } from './auth.js'
import { db } from './db.js'
import { HttpError, readJSON, send } from './http.js';

const NAME = /^[a-z0-9_-]{3,32}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const GENESIS = '0'.repeat(64);
const CATEGORIES = ['code', 'docs', 'ai', 'testing', 'other'];
const MAX_SPAN_S = 12 * 60 * 60;
const OVERLAP_SLACK_S = 5;

export async function register(req:IncomingMessage, res: ServerResponse): Promise<void>  {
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

interface SpanRecord {
    start: number;
    end: number;
    category: string;
    app: string;
    title: string;
    project?: string;
    prev: string;
    hash: string;
}

function checkSpan(s: SpanRecord, lastHash: string | null, lastEnd: number | null): string | undefined {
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
    const user = userFromRequest(req);
    if (!user) throw new HttpError(401, 'missing or wrong API key');

    const body = await readJSON(req) as { spans?: unknown };
    if (!Array.isArray(body.spans)) throw new HttpError(400, 'spans must be an array')
    
    let lastHash = user.last_hash;
    let lastEnd =  user.last_end;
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
            const error = checkSpan(s, lastHash, lastEnd);
            if (error) throw new HttpError(400, `span ${i}: ${error}`);

            insert.run(user.id, s.start, s.end, s.category, s.project ?? null, s.hash, s.prev);
            lastHash = s.hash;
            lastEnd = s.end;
            accepted++;
        }   
        db.prepare('UPDATE users SET last_hash = ?, last_end = ? WHERE id = ?').run(lastHash, lastEnd, user.id);
        db.exec('COMMIT');
    } catch (err) {
        db.exec('ROLLBACK');
        throw err;
    }
    send(res,200, { accepted, duplicates});
}

export function profile(res: ServerResponse, name: string): void {
    const user = db.prepare('SELECT id, name, created FROM users WHERE name = ?').get(name.toLowerCase()) as
        { id: number; name: string; created: number } | undefined;
    if(!user) throw new HttpError(404, 'no such user');

    const now = Math.floor(Date.now() / 1000);
    const todayStart = now - (now % 86400); //midnight utc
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
        SELECT start / 86400 AS day, SUM(end - start) AS secs,
            SUM(CASE WHEN category = 'ai' THEN end - start ELSE 0 END) AS ai
        FROM spans WHERE user_id = ? AND start >= ?
        GROUP BY day`).all(user.id, weekStart) as {day: number; secs: number; ai: number}[];
    const days = [];
    for (let d = weekStart / 86400; d <= todayStart/86400; d++) {
        const r = rows.find((row) => row.day === d);
        days.push({
            date: new Date(d * 86400 * 1000).toISOString().slice(0, 10),
            seconds: r?.secs ?? 0,
            aiSeconds: r?.ai ?? 0,
        });
    }
    
    send(res, 200, {
        name: user.name,
        since: new Date(user.created * 1000).toISOString().slice(0, 10),
        today: totals(todayStart),
        last7days: totals(weekStart),
        days,
    });
}