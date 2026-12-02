// to be used as npm run verify + maybe day

import * as fs from 'node:fs';
import { fileFor, GENESIS, sha256 } from "./store.js";

const arg = process.argv[2];
const date = arg ? new Date(`${arg}T12:00:00`): new Date();
const file = fileFor(date);

let text: string;
try {
    text = fs.readFileSync(file, 'utf-8');
} catch {
    console.log(`no file: ${file}`);
    process.exit(1);
}

let expectedPrev = GENESIS;
let lineNo = 0;
let ok = 0;
let unchained = 0;

for (const line of text.split('\n')) {
    lineNo++;
    if (!line.trim()) continue;

    let record;
    try {
        record = JSON.parse(line);
    } catch {
        console.log(`line ${lineNo}: not valid JSON`);
        process.exit(1);
    }

    if(record.hash === undefined) {
        unchained++;
        continue
    }

    const { hash, ...rest } = record;
    if (rest.prev !== expectedPrev) {
        console.log(`line ${lineNo}: chain broken (a line before was changed, deleted or moved.)`);
        process.exit(1);
    }
    if(sha256(JSON.stringify(rest)) !== hash) {
        console.log(`line ${lineNo}: content was changed`);
        process.exit(1);
    }
    expectedPrev = hash;
    ok++;
}

console.log(`OK: ${ok} lines verified` + (unchained ? `, ${unchained} old lines without hash skipped`: ''))