import { IncomingMessage } from "node:http";
import { HttpError } from "./http.js";

const hits = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number): void {
    const now = Date.now()
    const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
    if (recent.length >= max) {
        const waitS = Math.ceil((recent[0] + windowMs - now) / 1000);
        throw new HttpError(429, `too many requests, try again in ${waitS} s`);
    }
    recent.push(now)
    hits.set(key, recent);
}

const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

export function clientIp(req: IncomingMessage): string {
    const direct = req.socket.remoteAddress ?? 'unknown';
    if (!TRUST_PROXY || !LOOPBACK.includes(direct)) return direct;
    const header = req.headers['x-forwarded-for'];
    if (typeof header !== 'string') return direct;
    const last = header.split(',').at(-1)?.trim();
    return last || direct;
}

setInterval(() => {
    const cutoff = Date.now() - 60 *60 *1000;
    for (const [key,times] of hits) {
        if (times[times.length -1] < cutoff) hits.delete(key);
    }
}, 10 * 60 * 1000).unref();