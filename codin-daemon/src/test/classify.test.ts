import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../classify.js';

test('editors count as code', () => {
    assert.equal(classify({ app: 'Code', title: 'index.ts - codin'}), 'code');
})

test('the browser url wins over the tab title', () => {
    assert.equal(classify({ app: "FireFox", title: 'my docs', url:'https://claude.ai/chat'}), 'ai');
})

test('localhost is testing', () => {
    assert.equal(classify({ app: "FireFox", title: 'app', url: 'http://localhost:3000/'}), 'testing');
})

test('docs are found by the title when there is no url', () => {
    assert.equal(classify({ app: 'Safari', title: 'Array.map - JavaScript | MDN'}), 'docs');
})

test('everything else is other', () => {
    assert.equal(classify({ app: 'Spotify', title: 'some song'}), 'other')
})
