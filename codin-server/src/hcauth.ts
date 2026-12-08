import { randomBytes } from "node:crypto";
import { IncomingMessage, ServerResponse } from "node:http";
import { HttpError } from "./http.js";
import { cookie, createSession, readCookies } from './session.js';

const HC = process.env.HC_AUTH_URL ?? 'https://auth.hackclub.com';
const CLIENT_ID = process.env.HC_CLIENT_ID ?? '';
const CLIENT_SECRET = process.env.HC_CLIENT_SECRET ?? '';
const PUBLIC_URL = process.env.PUBLIC_URL ?? 'http://127.0.0.1:8080';
const REDIRECT_URI = new URL('/auth/callback', PUBLIC_URL).toString();
const SCOPES = 'openid verification_status';

function redirect(res: ServerResponse, to: string): void {
    res.writeHead(302, { Location: to });
    res.end();
}

export function login(res: ServerResponse): void {
    if (!CLIENT_ID || !CLIENT_SECRET) {
        throw new HttpError(500, 'HC_CLIENT_ID / HC_CLIENT_SECRET not set');
    }

    const state = randomBytes(16).toString('hex');
    res.appendHeader('Set-Cookie', cookie('codin_state', state, 10 * 60));
    const url = new URL('/oauth/authorize', HC);
    url.searchParams.set('client_id', CLIENT_ID);
    url.searchParams.set('redirect_uri', REDIRECT_URI);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', SCOPES);
    url.searchParams.set('state', state);
    redirect(res, url.toString());
}

export async function callback(req:IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (!code) {
        throw new HttpError(400, `login cancelled (${url.searchParams.get('error') ?? 'no code'})`);
    }
    if (!state || state !== readCookies(req).codin_state) {
        throw new HttpError(400, 'bad state, try again');
    }
    res.appendHeader('Set-Cookie', cookie('codin_state', '', 0));
    const tokenRes = await fetch(new URL('/oauth/token', HC), {
        method: 'POST',
        headers: { 'content-type': 'application/json'},
        body: JSON.stringify({
            client_id: CLIENT_ID,
            client_secret: CLIENT_SECRET,
            redirect_uri: REDIRECT_URI,
            code,
            grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(10_000)
    });
    const token = await tokenRes.json().catch(() => ({})) as { access_token?: string};
    if(!tokenRes.ok || !token.access_token) {
        console.error('hc token failed', tokenRes.status, token);
        throw new HttpError(502, 'Hack Club login failed (token)');
    }

    const meRes = await fetch(new URL('/api/v1/me', HC), {
        headers: { authorization: `Bearer ${token.access_token}`},
        signal: AbortSignal.timeout(10_000)
    });

    const me = await meRes.json().catch(() => ({})) as {
        identity?: { id?: string; verification_status?: string};
    }
    const id = me.identity?.id;
    if (!meRes.ok || typeof id !== 'string') {
        console.error('hc me failed', meRes.status, me)
        throw new HttpError(502, 'Hack Club login failed (me)');
    }

    createSession(res, { hc_id: id, hc_status: me.identity?.verification_status ?? 'unknown'})
    redirect(res, '/me')
}