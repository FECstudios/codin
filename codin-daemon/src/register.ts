import { CONFIG_FILE, loadConfig, saveConfig } from "./config.js";

const [name, server = 'http://127.0.0.1:8080'] = process.argv.slice(2);

if (!name) {
    console.error('usage: npm run register -- <name> [server url');
    process.exit(1);
}
if (loadConfig()) {
    console.error(`${CONFIG_FILE} already exists. Delete it first to register again`);
    process.exit(1);
}

const res = await fetch(new URL('/api/register', server), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
})
const body = await res.json() as { name?: string; apiKey?: string; error?: string};

if(!res.ok || !body.apiKey) {
    console.error(`register failed (${res.status}): ${body.error ?? 'no key in answer'}`); 
    process.exit(1);
}

saveConfig({ server, apiKey: body.apiKey });
console.log(`register as ${body.name}, key saved to ${CONFIG_FILE}`);
console.log('the key is shown only once: back up that file if you care about it');

