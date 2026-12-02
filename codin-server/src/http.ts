import { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY = 1_000_000;

export function send(res: ServerResponse, status: number, body?: unknown): void {
    res.writeHead(status, { 'Content-Type': "application/json"});
    res.end(body === undefined ? '' : JSON.stringify(body))
}

export function readJSON(req: IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
        if(!req.headers['content-type']?.startsWith('application/json')) {
            return reject(new HttpError(415, 'json only'));
        }
        let body = ''
        req.on('data', (chunk) => {
            body += chunk;
            if (body.length > MAX_BODY) {
                reject(new HttpError(413, 'body too large'));
                req.destroy();
            }
        });
        req.on('end', () => {
            try {
                resolve(JSON.parse(body));
            } catch {
                reject(new HttpError(400, 'bad json'));
            }
        })
        req.on('error', reject);
    })
}

export class HttpError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}