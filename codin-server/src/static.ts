import * as fs from 'node:fs';
import * as path from 'node:path'
import { ServerResponse } from 'node:http';
import { HttpError } from './http.js';

const PUBLIC = path.join(import.meta.dirname, '..', 'public');

const FILES: Record<string, string> = {
    'profile.html': 'text/html; charset=utf-8',
    'profile.css': 'text/css; charset=utf-8',
    'profile.js':  'text/javascript; charset=utf-8',
    'me.html':      'text/html; charset=utf-8',
    'me.js': 'text/javascript; charset=utf-8',
    'leaderboard.html': 'text/html; charset=utf-8',
    'leaderboard.js': 'text/javascript; charset=utf-8',
};

export function serveFile(res: ServerResponse, name: string): void {
    const type = FILES[name];
    if (!type) throw new HttpError(404, 'not found');
    let data: Buffer;
    try {
        data = fs.readFileSync(path.join(PUBLIC, name));
    } catch {
        throw new HttpError(404, 'not found')
    }
    res.writeHead(200, {
        'Content-Type': type,
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:",
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
    })
    res.end(data);
}