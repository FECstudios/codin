import * as http from 'http'

const DAEMON = { host: '127.0.0.1', port: 5917, path: '/event'};
const MIN_GAP_MS = 10 * 1000;

let lastSent = 0;

export interface DaemonStatus {
    upload: { error:string; pending: number; }
}

export function daemonStatus(): Promise<DaemonStatus | undefined> {
    return new Promise((resolve) => {
        const req = http.get({ ...DAEMON, path: '/summary', timeout: 1000}, (res) => {
            let body = '';
            res.on('data', (chunk) => (body += chunk));
            res.on('end', () => {
                try {
                    resolve(JSON.parse(body));
                } catch {
                    resolve(undefined);
                }
            });
        });
        req.on('error', () => resolve(undefined));
        req.on('timeout', () => req.destroy());
    })
}

export function notifyDeamon(type: string, project?: string, repo?: string): void {
    const now = Date.now();
    if (now - lastSent < MIN_GAP_MS) return;
    lastSent = now;

    const body = JSON.stringify({ source: 'vscode', type, project, repo });
    const req = http.request({
        ...DAEMON,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body)},
        timeout: 1000,
    });
    req.on('error', () => {});
    req.on('timeout', () => req.destroy());
    req.end(body);
}