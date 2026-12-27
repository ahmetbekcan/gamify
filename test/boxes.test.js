import test from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import { EMPTY_TABLE, headingText, insertBox, outline, parseContainer, parseLabeled, writeContainer, writeLabeled, moveBox, parseBoxes, parsePalette, parsePictures, removeBox, serializeBoxes, serializePalette, serializePictures, stepBox, writeHeading } from '../shared/boxes.js';
import { docToTable, docToText, tableExtensions, tableToDoc, textExtensions, textToDoc } from '../src/textdoc.js';

const schema = getSchema(textExtensions()), tableSchema = getSchema(tableExtensions());
const load = (md, links) => { const d = schema.nodeFromJSON(textToDoc(md, links)); d.check(); return d; };
const write = md => docToText(load(md));
const types = md => parseBoxes(md).map(r => r.map(b => b.type));

test('the text editor writes the same Markdown it reads', () => {
  for (const md of ['plain', 'two\nlines', 'a\n\nb', '**bold** and *it* and ~~no~~ and `code`', '***both***', '- a\n- b\n  - c\n- d', '3. x\n4. y', '- [ ] a\n- [x] b\n  - [ ] c',
    '### H\n\ntext', '> quote\n>\n> more', '```js\n## x\n```', '---', '[site](https://a.b/c_d)', 'see ![cat](images/cat.png) here', '- a\n\n  second part\n- b', '1. a\n   - b', 'snake_case_name', 'a & b "c" <b>x</b>', '10. a\n11. b']) assert.equal(write(md), md, md);
  assert.equal(write('# Big\n\n## Mid'), '### Big\n\n### Mid');
});

test('typed signs stay ordinary letters', () => {
  const signs = ['*', '_', '#', '-', '+', '>', '`', '[', ']', '(', ')', '!', '|', '~', '=', '1.', '2)', '<', '<!--', '-->', '\\', '&amp;', ' ', '  ', 'a', 'word', '[ ]', '---', '```', '~~~', '##', ':', '$', 'ş', '**'];
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 6000; i++) {
    const line = () => Array.from({ length: 1 + rnd(6) }, () => signs[rnd(signs.length)]).join('').trim() || 'x';
    const want = [line(), line()], brk = rnd(2);
    const content = brk ? [{ type: 'paragraph', content: [{ type: 'text', text: want[0] }, { type: 'hardBreak' }, { type: 'text', text: want[1] }] }] : want.map(t => ({ type: 'paragraph', content: [{ type: 'text', text: t }] }));
    const doc = schema.nodeFromJSON({ type: 'doc', content }), md = docToText(doc);
    const back = load(md), got = [];
    back.descendants(n => { if (n.type.name === 'paragraph') got.push(n.textBetween(0, n.content.size, '', x => x.type.name === 'hardBreak' ? '\n' : '')); });
    assert.deepEqual(got, brk ? [want.join('\n')] : want, JSON.stringify({ want, md }));
  }
});

test('links listed at the end of a text are kept when it is edited', () => {
  const [[b]] = parseBoxes('see [docs][1]\n\n[1]: https://a.b');
  assert.equal(docToText(load(b.md, b.links)), 'see [docs](https://a.b)');
  load('[x](javascript:alert(1))').descendants(n => assert.equal(n.marks.length, 0));
});

test('tables', () => {
  const again = md => docToTable(tableSchema.nodeFromJSON(tableToDoc(md)));
  for (const md of ['| A | B |\n| --- | --- |\n| 1 | **x** |', '| a \\| b | c<br>d |\n| --- | --- |\n|  | `x` |', EMPTY_TABLE.replace(/\| {2}(?=\|)/g, '|  ')]) assert.equal(again(md), md);
  assert.deepEqual(types(EMPTY_TABLE), [['table']]);
});

test('boxes of every kind, side by side, survive saving', () => {
  const md = 'intro\n\n<!-- row -->\n\ntext\n\n- a\n\n<!-- next -->\n\n![x](images/x.png)\n\n<!-- next -->\n\n- `#ff0000` Fire\n\n<!-- /row -->\n\n| A |\n| --- |\n| 1 |\n\nend';
  assert.deepEqual(types(md), [['text'], ['text', 'pictures', 'palette'], ['table'], ['text']]);
  assert.equal(serializeBoxes(parseBoxes(md)), md);
  const twins = [['text', 'a'], ['text', 'b'], ['text', '- l'], ['palette', '- `#fff`'], ['palette', '- `#000`'], ['pictures', '![](a.png)'], ['pictures', '![](b.png)']].map(([type, m]) => [{ type, md: m }]);
  assert.deepEqual(parseBoxes(serializeBoxes(twins)).map(r => r.map(({ type, md: m }) => ({ type, md: m }))), twins);
  const gaps = [[['text', ''], ['text', 'x']], [['pictures', '']], [['text', 'a']], [['text', '']], [['text', 'b']], [['palette', '']]].map(r => r.map(([type, m]) => ({ type, md: m })));
  assert.deepEqual(parseBoxes(serializeBoxes(gaps)).map(r => r.map(({ type, md: m }) => ({ type, md: m }))), gaps, 'empty boxes stay');
  assert.equal(serializeBoxes([[{ type: 'heading', md: '## H' }], [{ type: 'text', md: '' }]]), '## H\n\n<!-- text -->');
  assert.equal(serializeBoxes([]), '');
  assert.equal(outline('## H'), '## H');
  assert.equal(outline('## H', { room: true }), '## H\n\n<!-- text -->');
});

test('damaged markers never lose text', () => {
  for (const md of ['<!-- row -->\n\na\n\nb', 'a\n\n<!-- /row -->\n\nb', 'a\n\n<!-- next -->\n\nb', '<!-- row -->\n\n<!-- /row -->\n\na b', '<!-- row -->\n\na\n\n| t |\n| --- |\n| b |\n\nc\n\n<!-- next -->\n\nd', '<!-- row -->\n\n1a\n\n<!-- next -->\n\n2\n\n<!-- next -->\n\n3\n\n<!-- next -->\n\n4b']) {
    const kept = serializeBoxes(parseBoxes(md));
    for (const w of md.replace(/<!--.*?-->/g, '').split(/[\s|-]+/).filter(Boolean)) assert.ok(kept.includes(w), `${w} in ${md}`);
    assert.equal(serializeBoxes(parseBoxes(kept)), kept);
    assert.ok(parseBoxes(md).every(r => r.length <= 3));
  }
});

test('pictures and palettes', () => {
  const pics = [{ src: 'images/a.png', note: 'a [b] *c* \\', title: '' }, { src: 'art/my pic (1).png', note: '', title: 'T' }];
  assert.deepEqual(parsePictures(serializePictures(pics)), pics);
  const colors = [{ hex: '#ff0000', name: 'Fire *hot*' }, { hex: '#0f0', name: '' }];
  assert.deepEqual(parsePalette(serializePalette(colors)), colors);
});

test('moving boxes', () => {
  const b = id => ({ id, md: id }), ids = rows => rows.map(r => r.map(x => x.id).join('')).join(' ');
  const rows = [[b('a')], [b('b')], [b('c'), b('d')]];
  assert.equal(ids(moveBox(rows, 'a', 'b', 'right')), 'ba cd');
  assert.equal(ids(moveBox(rows, 'a', 'c', 'left')), 'b acd');
  assert.equal(ids(moveBox([[b('x')], [b('c'), b('d'), b('e')]], 'x', 'c', 'left')), 'x cde');
  assert.equal(ids(moveBox(rows, 'd', 'a', 'above')), 'd a b c');
  assert.equal(ids(moveBox(rows, 'c', 'd', 'right')), 'a b dc');
  assert.equal(ids(stepBox(rows, 'c', -1)), 'a b c d');
  assert.equal(ids(stepBox(rows, 'a', 1)), 'b a cd');
  assert.equal(ids(insertBox(rows, b('n'), 'a', 'below')), 'a n b cd');
  assert.equal(ids(removeBox(rows, 'b')), 'a cd');
});

test('headings are boxes with a row of their own', () => {
  const md = '# Top\n\nintro\n\n### small\n\n## One\n\n## Two\n\n<!-- row -->\n\na\n\n<!-- next -->\n\nb\n\n<!-- /row -->\n\n##';
  assert.deepEqual(types(md), [['heading'], ['text'], ['heading'], ['heading'], ['text', 'text'], ['heading']]);
  assert.equal(serializeBoxes(parseBoxes(md)), md);
  assert.deepEqual(types('<!-- row -->\n\na\n\n## H\n\n<!-- next -->\n\nb\n\n<!-- /row -->'), [['text'], ['heading'], ['text']]);
  assert.equal(parseBoxes('Under\nlined\n---')[0][0].md, '## Under lined');
  for (const text of ['Who?', '# x', 'a *b* ##', '']) assert.equal(headingText(parseBoxes(writeHeading(text))[0][0].md), text);
  const h = { id: 'h', type: 'heading', md: '## H' }, a = { id: 'a', type: 'text', md: 'a' };
  for (const [x, y] of [['h', 'a'], ['a', 'h']]) assert.deepEqual(moveBox([[h], [a]], x, y, 'right'), [[h], [a]]);
  assert.deepEqual(moveBox([[h], [a]], 'h', 'a', 'below'), [[a], [h]]);
});

test('fields, dropdowns and containers', () => {
  for (const x of [{ label: 'Genre', value: 'cozy *farm* [x] <b>' }, { label: 'a:** b', value: '' }, { label: '', value: '- 1' }, { label: 'Level', value: 'A | B', options: ['A | B', 'x --> y', '<i> & --', 'ş'] }, { label: '', value: '', options: [] }]) {
    const md = writeLabeled(x), rows = parseBoxes(`before\n\n${md}\n\n${md}\n\nafter`), type = x.options ? 'select' : 'field';
    assert.deepEqual(rows.map(r => r[0].type), ['text', type, type, 'text'], md);
    assert.deepEqual(parseLabeled(rows[1][0].md), x);
  }
  const inner = '### Look\n\n<!-- row -->\n\n<!-- text -->\n\n<!-- next -->\n\n<!-- pictures -->\n\n<!-- /row -->\n\n' + writeLabeled({ label: 'Side', value: 'Good', options: ['Good', 'Bad'] });
  const md = `<!-- row -->\n\n${writeContainer(inner)}\n\n<!-- next -->\n\nnote\n\n<!-- /row -->\n\nend`, rows = parseBoxes(md);
  assert.deepEqual(rows.map(r => r.map(b => b.type)), [['container', 'text'], ['text']]);
  assert.equal(parseContainer(rows[0][0].md), inner);
  const twice = writeContainer(`a\n\n${writeContainer('b')}\n\nc`);
  assert.deepEqual([types(`${twice}\n\nd`), types(parseContainer(twice)), types(writeContainer(''))], [[['container'], ['text']], [['text'], ['container'], ['text']], [['container']]]);
  assert.equal(serializeBoxes(rows), md);
  assert.deepEqual(parseBoxes(inner, 3).map(r => r.map(b => b.type)), [['heading'], ['text', 'pictures'], ['select']]);
  assert.equal(outline(md).includes('Good | Bad') && !/\*\* Good|note|end/.test(outline(md)), true);
  assert.deepEqual(types('<!-- container -->\n\na\n\n<!-- container -->\n\nb\n\n<!-- /container -->'), [['text'], ['container']]);
  assert.deepEqual(types('<!-- container -->\n\nkept\n\n<!-- choices: a -->\n\n# next'), [['text'], ['select'], ['heading']]);
});
