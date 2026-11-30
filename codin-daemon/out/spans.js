const MAX_GAP_MS = 30 * 1000;
export class SpanTracker {
    onClose;
    current;
    constructor(onClose) {
        this.onClose = onClose;
    }
    update(w, category, now = Date.now()) {
        const c = this.current;
        const continues = c !== undefined && now - c.end <= MAX_GAP_MS;
        if (c && continues && c.category === category) {
            c.end = now;
            return;
        }
        const start = c && continues ? c.end : now;
        this.close();
        this.current = { start, end: now, category, app: w.app, title: w.title };
    }
    get open() {
        return this.current;
    }
    close() {
        const c = this.current;
        if (c && c.end > c.start)
            this.onClose(c);
        this.current = undefined;
    }
}
