import * as fs from 'node:fs'
import { CONFIG_FILE, loadConfig, saveConfig } from './config.js'
import { STATE_FILE as UPLOAD_STATE } from './upload.js'

const [apiKey, server = 'http://127.0.0.1:8080'] = process.argv.slice(2)

if (!apiKey || !/^codin_[0-9a-f]{48}$/.test(apiKey)) {
    console.error('usage: npm run login -- <API key from /me>')
    process.exit(1)
}

let res: Response;
try {
    res = await fetch(new URL('/api/whoami', server), {
        headers: { authorization: `Bearer ${apiKey}`},
        signal: AbortSignal.timeout(10_000),
    })
} catch (err) {
    console.error(`could not reach ${server}: ${(err as Error).message}`);
    process.exit(1);
}
const body = await res.json().catch(() => ({})) as { name?: string; error?: string};
if (!res.ok || !body.name) {
    console.error(`login failed (${res.status}): ${body.error ?? 'no name in answer'}`)
    process.exit(1)
}
const old = loadConfig()
saveConfig({ server, apiKey, name: body.name });
console.log(`logged in as ${body.name}, key saved to ${CONFIG_FILE}`);

if (old && (old.server !== server || old.name !== body.name)) {
    fs.rmSync(UPLOAD_STATE, { force: true });
    console.log('new account or server: all local spans will be uploaded again')
}

console.log('restart the daemon so it uses the new key')