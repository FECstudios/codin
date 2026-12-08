import * as fs from 'node:fs'
import * as path from 'node:path'
import { backup } from 'node:sqlite'
import { db } from './db.js';

const KEEP = 14;

const dir = process.argv[2];
if (!dir) {
    console.error('usage: npm run backup -- <folder>')
    process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });

const file = path.join(dir, `codin-${new Date().toISOString().slice(0, 10)}.db`);
fs.rmSync(file, { force: true })
const pages = await backup(db, file);
db.close();
fs.chmodSync(file, 0o600);
console.log(`backup: ${file} (${pages} pages)`);

const old = fs.readdirSync(dir).filter((f) => /^codin-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
for (const f of old.slice(0, -KEEP)) {
    fs.rmSync(path.join(dir, f));
    console.log(`deleted old backup ${f}`);
}