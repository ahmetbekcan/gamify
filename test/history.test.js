import test from 'node:test';
import assert from 'node:assert/strict';
import { History, sizeOfChange } from '../shared/history.js';

test('undo goes back in steps that make sense', () => {
  const h = new History();
  let now = 0, page = '';
  const go = (next, wait) => { now += wait; h.add(page, next, now); page = next; };
  for (const c of 'hello') go(page + c, 200);
  go(page + ' again', 2000);
  go(page + '<!-- a whole new box -->', 300);
  page = h.undo(page); assert.equal(page, 'hello again');
  page = h.undo(page); assert.equal(page, 'hello');
  page = h.redo(page); assert.equal(page, 'hello again');
  page = h.undo(h.undo(page) && 'hello') ?? page;
  assert.equal(h.undo(''), null);
  go('new', 5000); assert.equal(h.redo(page), null, 'a new change ends redo');
  go('new', 10); assert.equal(h.past.length, 1);
});

test('typing in a box that was just added is its own step', () => {
  const h = new History(), added = 'text <!-- a whole new box -->';
  h.add('text', added, 1000);
  h.add(added, added + 'a', 1300);
  h.add(added + 'a', added + 'ab', 1500);
  assert.equal(h.undo(added + 'ab'), added);
  assert.equal(h.undo(added), 'text');
});

test('one step never grows without end, and moving counts as a change', () => {
  const h = new History();
  let page = '';
  for (let i = 0; i < 40; i++) { h.add(page, page + 'x', i * 300); page += 'x'; }
  assert.ok(h.past.length >= 2 && h.past.length <= 4);
  assert.ok(sizeOfChange('a long first box | second', 'second | a long first box') > 8);
  assert.deepEqual([sizeOfChange('aa', 'aaa'), sizeOfChange('x', 'x'), sizeOfChange('', 'ab')], [1, 0, 2]);
});
