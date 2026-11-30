import * as fs from 'node:fs';
import { fileFor } from './store.js';
export function summarize(date, open) {
    const byCategory = {};
    let totalSeconds = 0;
    const add = (category, secs) => {
        byCategory[category] = (byCategory[category] ?? 0) + secs;
        totalSeconds += secs;
    };
    let text = '';
    try {
        text = fs.readFileSync(fileFor(date), 'utf8');
    }
    catch {
        // no data for today
    }
    for (const line of text.split('\n')) {
        if (!line.trim())
            continue;
        try {
            const span = JSON.parse(line);
            add(span.category, span.end - span.start);
        }
        catch {
            // skip corrupted lines
        }
    }
    if (open)
        add(open.category, Math.round((open.end - open.start) / 1000));
    return { date: date.toLocaleDateString('sv-SE'), totalSeconds, byCategory };
}
