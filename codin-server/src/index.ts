import * as http from 'node:http';
import { HttpError,send } from './http.js';
import { deleteAccount, rotateKey, profile, register, uploadSpans, uploadCommits, whoami, leaderboard } from './routes.js';
import { serveFile } from './static.js';
import { callback, login } from './hcauth.js';
import { createAccount, linkAccount, logout, me, newKey } from './me.js';
import { db } from './db.js';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '127.0.0.1';

const server = http.createServer(async (req , res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
        if (req.method === 'GET' && url.pathname === '/') {
            res.writeHead(302, { location: '/me' });
            return res.end();
        }
        if (req.method === 'GET' && url.pathname === '/healthz') {
            db.prepare('SELECT 1').get();
            return send(res, 200, { ok: true })
        }
        if (req.method === 'POST' && url.pathname === '/api/commits') return await uploadCommits(req,res)
        if (req.method === 'POST' && url.pathname === '/api/register') return await register(req,res);
        if (req.method === 'POST' && url.pathname === '/api/spans') return await uploadSpans(req, res);
        if (req.method === 'POST' && url.pathname === '/api/key/rotate') return rotateKey(req, res);
        if (req.method === 'DELETE' && url.pathname === '/api/account') return await deleteAccount(req, res)
        if (req.method === 'GET' && url.pathname === '/api/whoami') return whoami(req, res)
        if (req.method === 'GET' && url.pathname === '/auth/login') return login(res);
        if (req.method === 'GET' && url.pathname === '/auth/callback') {
            return await callback(req, res, url);
        }
        if (req.method === 'GET' && url.pathname === '/api/leaderboard') return leaderboard(res, url.searchParams.get('tz'));
        if (req.method === 'GET' && url.pathname === '/leaderboard') return serveFile(res, 'leaderboard.html')
        if (req.method === 'POST' && url.pathname === '/auth/logout') return logout(req,res);
        if (req.method === 'GET' && url.pathname === '/me') return serveFile(res, "me.html");
        if (req.method === 'GET' && url.pathname === '/api/me') return me(req,res);
        if (req.method === 'POST' && url.pathname === '/api/me/create') {
            return await createAccount(req, res);
        }
        if (req.method === 'POST' && url.pathname === '/api/me/link') return linkAccount(req, res);
        if (req.method === 'POST' && url.pathname === '/api/me/key') return newKey(req,res);
        
        const user = /^\/api\/users\/([a-z0-9_-]+)$/i.exec(url.pathname);
        if (req.method === 'GET' && user) return profile(res, user[1], url.searchParams.get('tz'));

        if (req.method === 'GET' && /^\/u\/[a-z0-9_-]+\/?$/i.test(url.pathname)) {
            return serveFile(res, 'profile.html')
        }
        const file = /^\/static\/([a-z0-9.-]+)$/.exec(url.pathname);
        if(req.method === 'GET' && file) return serveFile(res, file[1])

        send(res, 404, { error: 'not found' });
    }catch (err){
        if (err instanceof HttpError) return send(res, err.status, { error: err.message });
        console.error(err);
        send(res, 500, { error: 'internal error'})
        
    }
})

server.listen(PORT, HOST, () => console.log(`codin server on http://${HOST}:${PORT}`))

function shutdown(signal: string): void {
    console.log(`${signal}: shutting down`);
    server.close(() => {
        db.close();
        process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'))