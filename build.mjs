import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { buildPages, escape, page, postPath } from './site.mjs';
import { parseSource, revision } from './content.mjs';

const source = new URL('posts/',import.meta.url);
const dist = new URL('dist/',import.meta.url);
const files = (await readdir(source).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return [];
})).filter(file => file.endsWith('.md')).sort();
const sourcePosts = await Promise.all(files.map(async file =>
  parseSource(file.slice(0,-3),await readFile(new URL(encodeURIComponent(file),source),'utf8'))
));
const posts = process.argv.includes("--include-samples") ? sourcePosts : sourcePosts.filter(post => !post.sample);
const pages = buildPages(posts,{ admin:true });
const versions = await Promise.all(posts.map(async post => [post.id,await revision(post)]));
const exampleCareer = posts.some(post => post.id==='handover' && post.sample) &&
  posts.some(post => post.id==='certificate' && post.sample);
if (exampleCareer) {
  const career = await readFile(new URL('career.html',import.meta.url),'utf8');
  pages.set('career.html',career.replace(/href="write\.html">글 올리기/, 'href="/admin">관리자'));
} else {
  const work = posts.filter(post => !post.sample && post.category==='일').sort((a,b)=>b.date.localeCompare(a.date));
  const records = work.length ?
    '<ul>'+work.map(post=>'<li><a href="'+postPath(post)+'">'+escape(post.title)+'</a></li>').join('')+'</ul>' :
    '<p>등록된 경력 기록이 없습니다.</p>';
  pages.set('career.html',page('경력','경력','<div class="narrow"><h1>경력</h1>'+records+'</div>',{admin:true}));
}
pages.set('publication.json',JSON.stringify({versions:Object.fromEntries(versions),categories:[...new Set(['일','생활', ...posts.map(post=>post.category)])]}));
await rm(dist,{recursive:true,force:true});
await mkdir(new URL('vendor/',dist),{recursive:true});
await Promise.all([
  ...Array.from(pages, ([file,html]) => writeFile(new URL(encodeURIComponent(file),dist),html)),
  ...['journal.css','site.mjs','assets','vendor/markdown-it.mjs','vendor/markdown-it.LICENSE'].map(file =>
    cp(new URL(file,import.meta.url),new URL(file,dist),{recursive:true})
  ),
  writeFile(new URL('_headers',dist), '/publication.json\n  Cache-Control: no-store\n')
]);
console.log('정적 페이지 '+pages.size+'개 생성');
