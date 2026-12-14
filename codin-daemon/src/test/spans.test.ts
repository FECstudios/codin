import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Span, SpanTracker } from '../spans.js';

const w = { app: 'Code', title: 'a.ts' };

function tracker() {
    const closed: Span[] = [];
    const t = new SpanTracker((s) => closed.push({ ...s }));
    const result = () => closed.map((s) => [s.category, s.start, s.end]);
    return { t, result }
}

test('samples close together grow one span', () => {
    const { t, result } = tracker();
    t.update(w, 'code', 'p', 0);
    t.update(w, 'code', 'p', 5_000);
    t.update(w, 'code', 'p', 10_000);
    t.close();
    assert.deepEqual(result(), [['code', 0, 10_000]]);
})

test('a new category starts where the old one ended', () => {
    const { t, result } = tracker();
    t.update(w, 'code', 'p', 0);
    t.update(w, 'code', 'p', 5_000);
    t.update(w, 'ai', 'p', 10_000);
    t.close();
    assert.deepEqual(result(), [['code', 0, 5_000], ['ai', 5_000, 10_000]]);
})

test('a gap over 30 s starts a fresh span', () => {
    const { t, result } = tracker();
    t.update(w, 'code', 'p', 0);
    t.update(w, 'code', 'p', 5_000);
    t.update(w, 'code', 'p', 60_000);
    t.update(w, 'code', 'p', 65_000);
    t.close();
    assert.deepEqual(result(), [['code', 0, 5_000], ['code', 60_000, 65_000]]);
})

test('close(endAt) cuts off idle time', () => {
    const { t, result } = tracker();
    for (const now of [0, 20_000, 40_000, 60_000]) t.update(w, 'code', 'p', now);
    t.close(30_000);
    assert.deepEqual(result(), [['code', 0, 30_000]])
})