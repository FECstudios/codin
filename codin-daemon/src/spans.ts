import { Category } from './classify.js';
import { ActiveWindow } from './window.js';

export interface Span {
    start: number;
    end: number;
    category: Category;
    app: string;
    title: string;
}

const MAX_GAP_MS = 30 * 1000;

export class SpanTracker {
    private current?: Span;

    constructor(private onClose: (span: Span) => void) {}

    update(w: ActiveWindow, category: Category, now = Date.now()): void {
        const c = this.current;
        const continues = c !== undefined && now - c.end <= MAX_GAP_MS;
        if(c && continues && c.category === category) {
            c.end = now;
            return;
        }

        const start = c && continues ? c.end : now;
        this.close();
        this.current = { start, end: now, category, app: w.app, title: w.title };
    }

    get open(): Span | undefined {
        return this.current;
    }
    
    close(): void {
        const c = this.current;
        if (c && c.end > c.start) this.onClose(c);
        this.current = undefined
    }
}