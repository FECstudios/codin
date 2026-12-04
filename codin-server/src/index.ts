import * as http from 'node:http';
import { HttpError,send } from './http.js';
import { profile, register, uploadSpans } from './routes.js';
import { serveFile } from './static.js';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '127.0.0.1';

const server = http.createServer(async (req , res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
        if (req.method === 'POST' && url.pathname === '/api/register') return await register(req,res);
        if (req.method === 'POST' && url.pathname === '/api/spans') return await uploadSpans(req, res);

        const user = /^\/api\/users\/([a-z0-9_-]+)$/i.exec(url.pathname);
        if (req.method === 'GET' && user) return profile(res, user[1]);

        if (req.method === 'GET' && /^\/u\/[a-z0-9_-]+\/?$/i.test(url.pathname)) {
            return serveFile(res, 'profile.html')
        }
        const file = /^\/u\/[a-z0-9_-]+\/?$/i.exec(url.pathname);
        if(req.method === 'GET' && file) return serveFile(res, file[1])

        send(res, 404, { error: 'not found' });
    }catch (err){
        if (err instanceof HttpError) return send(res, err.status, { error: err.message });
        console.error(err);
        send(res, 500, { error: 'internal error'})
        
    }
})

server.listen(PORT, HOST, () => console.log(`codin server on http://${HOST}:${PORT}`))