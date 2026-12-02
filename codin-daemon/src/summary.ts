import * as fs from 'node:fs'
import { Category } from "./classify.js";
import { Span } from "./spans.js";
import { fileFor } from './store.js'

export interface Summary {
    date: string;
    totalSeconds: number;
    byCategory: Partial<Record<Category, number>>;
    byProject: Record<string, number>;
}

export function summarize(date: Date, open?: Span): Summary {
    const byCategory: Partial<Record<Category, number>> = {};
    const byProject: Record<string, number> = {};
    let totalSeconds = 0;
    const add = (category: Category, secs: number, project = '(no project)') => {
        byCategory[category] = (byCategory[category] ?? 0) + secs;
        byProject[project] = (byProject[project] ?? 0) + secs;
        totalSeconds += secs;
    };

    let text = '';
    try {
        text = fs.readFileSync(fileFor(date), 'utf8');
    } catch {
        // no data for today
    }
    for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        try {
            const span = JSON.parse(line);
            add(span.category, span.end - span.start, span.project)
        } catch {
            // skip corrupted lines
        }
    }

    if (open) add(open.category, Math.round((open.end - open.start) / 1000), open.project);
    return { date: date.toLocaleDateString('sv-SE'), totalSeconds, byCategory, byProject};
}