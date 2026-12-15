import * as http from 'node:http'

export const PORT = 5917;
const MAX_BODY = 10_000;

const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`]
export interface ActivityEvent {
    source: string;
    type: string;
    time: number;
    url?: string;
    project?: string;
    repo?: string;
}

export function startServer(
    onEvent: (e: ActivityEvent) => void,
    getSummary: () => unknown,
): http.Server {
    const server = http.createServer((req, res) => {
        const send = (status: number, body?: unknown) => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(body === undefined ? '' : JSON.stringify(body));
        };
        if (!HOSTS.includes(req.headers.host ?? '')) return send(403, {error: 'wrong host'})
        if (req.method === 'GET' && req.url === '/summary') {
            return send(200, getSummary());
        }
        if (req.method === 'POST' && req.url === "/event"){
            if (!req.headers['content-type']?.startsWith('application/json')) {
                return send(415, { error: 'json only' });
            }
        let body = '';
        req.on('data', (chunk) => {
            body += chunk;
            if (body.length > MAX_BODY) req.destroy();
        });
        req.on('end', () => {
            try {
                const e = JSON.parse(body);
                if (typeof e.source !== 'string' || typeof e.type !== 'string') {
                    return send(400, {error: 'source and type required'});
                }
                onEvent({ source: e.source, type: e.type, time: Date.now(), url: e.url, project: e.project, repo: typeof e.repo === 'string' ? e.repo: undefined, });
                send(204);
            } catch {
                send(400, { error: 'bad json'});
            }
        });
        return;
        }
        send(404, {error: 'not found'});
    })

    server.on('error', (err: NodeJS.ErrnoException) => {
        if(err.code === 'EADDRINUSE') {
            console.error('another codin deamon is already running, this one stops');
            process.exit(0);
        }
        console.error('server issue: ', err.message)
    });
    
    server.listen(PORT, '127.0.0.1', () => console.log(`server: http://127.0.0.1:${PORT}`));
    return server;
}