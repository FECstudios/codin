import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '../auth.js'
import { checkSpan, SpanRecord } from '../routes.js';

const GENESIS = '0'.repeat(64);
const now = Math.floor(Date.now() / 1000);

function span(fields: Partial<Omit<SpanRecord, 'hash'>> = {}):
    SpanRecord {
        const rest = { start: now - 600, end: now - 300, category: 'code', app: 'Code', title: 'a.ts', prev: GENESIS, ...fields};
        return { ...rest, hash: sha256(JSON.stringify(rest))};
    }

test('a correct first span passes', () => {
    assert.equal(checkSpan(span(), null, null), undefined);
});

test('changing a span after hashing is caught', () => {
    assert.equal(checkSpan({ ...span(), title: 'changed.ts'}, null, null), 'hash does not match content');
})

test('the next span must point at the last hash', () => {
    const first = span();
    const second = span({ start: now - 300, end: now - 100, prev: first.hash});
    assert.equal(checkSpan(second, first.hash, first.end), undefined);
    assert.equal(checkSpan(second, 'f'.repeat(64), first.end), 'chain broken');
});

test('overlapping spans are refused', () => {
    assert.equal(checkSpan(span(), null, now - 400), 'overlaps an earlier span');
})

test('spans in the future are refused', () => {
    assert.equal(checkSpan(span({ end: now + 3600 }), null, null), 'span is in the future');
})

test('spans longer than 12 h are refused', () => {
    assert.equal(checkSpan(span({ start: now - 13 * 3600 }), null, null), 'span longer than 12 h');
})

test('unknown categories are refused', () => {
    assert.equal(checkSpan(span({ category: 'gaming'}), null, null), 'unknown category')
})