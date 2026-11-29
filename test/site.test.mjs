import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bodyHTML, buildPages, readMarkdown } from '../site.mjs';

test('Markdown imports keep Korean filenames and support an optional title', () => {
  assert.deepEqual(readMarkdown('\uFEFF# 글 제목\r\n\r\n본문','새 기록.MD'), {
    id:'새-기록', title:'글 제목', markdown:'본문'
  });
  assert.equal(readMarkdown('제목 없는 메모','일기.md').title,'일기');
  assert.throws(()=>readMarkdown('# 빈 글','empty.md'));
  assert.throws(()=>readMarkdown('본문','...md'));
});

test('public output escapes uploaded HTML and renders Markdown without client scripts', () => {
  const p={...readMarkdown('# 오늘\n**메모**\n\n<b>원문</b>','기록.md'),title:'<오늘>',category:'읽기 & 쓰기',date:'2026-01-06'};
  const pages=buildPages([p]);
  const html=pages.get('post-기록.html');
  assert.match(html, /&lt;오늘&gt;/);
  assert.match(html, /<strong>메모<\/strong>/);
  assert.match(html, /&lt;b&gt;원문&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<script/);
  assert.match(pages.get('archive.html'), /2026/);
  const category=[...pages.keys()].find(path=>path.startsWith('category-'));
  assert.match(pages.get(category),/읽기 &amp; 쓰기/);
  assert.throws(()=>bodyHTML({...p, markdown:'![그림](local.png)'}),/https/);
});

test('checked-in public pages match the Markdown source records', async () => {
  const root=new URL('../',import.meta.url);
  const posts=JSON.parse(await readFile(new URL('posts.json',root),'utf8'));
  for (const [path,html] of buildPages(posts)) {
    assert.equal(await readFile(new URL(path,root),'utf8'),html,path);
  }
});
