import { PORT } from './server.js'
import { Summary } from './summary.js'

interface Status extends Summary {
    lastSeen: Record<string, number>;
    upload: { lastOk: string; sent: number; pending: number; error: string;}
}

function duration(secs: number): string {
    const h = Math.floor(secs / 3600)
    const m = Math.floor((secs % 3600) / 60)
    return h ? `${h} h ${m} min` : `${m} min`
}

function list(title: string, totals: Record<string, number | undefined>): void {
    console.log(`\n${title}`);
    const rows = Object.entries(totals).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    if (rows.length === 0) console.log('    nothing yet');
    for (const [name, secs] of rows) console.log(`   ${name.padEnd(16)} ${duration(secs ?? 0)}`);
}

const res = await fetch(`http://127.0.0.1:${PORT}/summary`, { signal: AbortSignal.timeout(2000) })
    .catch(() => undefined);

if (!res?.ok) {
    console.error('daemon is not running start it with npm start')
    process.exit(1)
}
const s = await res.json() as Status;

console.log(`today (${s.date}): ${duration(s.totalSeconds)}`);
list('by category', s.byCategory)
list('by project', s.byProject);

console.log('\nlast signal');
for (const [source, time] of Object.entries(s.lastSeen)) {
    console.log(`   ${source.padEnd(16)} ${Math.round((Date.now() - time) / 1000)} s ago`)
}

const u = s.upload;
console.log(`\nupload: ${u.error ? `ERROR ${u.error}` : `ok`}`);
console.log(`   last ok ${u.lastOk || 'never'}, sent ${u.sent}, waiting ${u.pending}`)