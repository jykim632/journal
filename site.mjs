import MarkdownIt from './vendor/markdown-it.mjs';

const parser = new MarkdownIt({ html: false, typographer: false });
const normalImage = parser.renderer.rules.image;
parser.renderer.rules.image = (tokens, index, ...other) => {
  const src = tokens[index].attrGet('src');
  if (!/^https:\/\//i.test(src)) throw new Error('본문 이미지에는 https로 시작하는 주소를 넣어 주세요.');
  return normalImage(tokens, index, ...other);
};
const dateFormat = new Intl.DateTimeFormat('ko-KR', { year:'numeric', month:'long', day:'numeric', timeZone:'UTC' });
export const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const postPath = post => 'post-' + encodeURIComponent(post.id) + '.html';
const categoryPath = name => 'category-' + Array.from(name, c => c.codePointAt(0).toString(36)).join('-') + '.html';
export function readMarkdown(text, filename) {
  if (!/\.md$/i.test(filename)) throw new Error('.md 파일을 선택해 주세요.');
  const base = filename.slice(0,-3).normalize('NFC');
  const id = base.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'');
  if (!id || id.length > 72) throw new Error('파일 이름에 글자나 숫자를 넣고 72자 이내로 줄여 주세요.');
  const body = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  const heading = /^#\s+(.+?)[ \t]*\n/.exec(body+'\n');
  const markdown = heading ? body.slice(heading[0].length).trim() : body;
  if (!markdown) throw new Error('파일에 본문을 한 줄 이상 적어 주세요.');
  return { id, title:heading ? heading[1] : base, markdown };
}
export function bodyHTML(p) {
  const photo = p.sample && p.id==='saturday' ? '<figure><img loading="lazy" src="assets/bread.jpg" alt="껍질이 노릇하게 구워진 빵"><figcaption>집에 오는 길에 빵 끝부터 조금 뜯어 먹었다. · 자료사진</figcaption></figure>' : '';
  return photo + '<div class="markdown">'+parser.render(p.markdown)+'</div>';
}
function article(p, standalone=false) {
  const heading=standalone?'h1':'h2';
  const title=standalone?escape(p.title):'<a href="'+postPath(p)+'">'+escape(p.title)+'</a>';
  const sample=p.sample?' <small>예시 글</small>':'';
  return '<article id="'+escape(p.id)+'"><div class="meta"><time datetime="'+p.date+'">'+dateFormat.format(new Date(p.date))+'</time><a href="'+categoryPath(p.category)+'">'+escape(p.category)+'</a>'+sample+'</div><'+heading+'>'+title+'</'+heading+'>'+bodyHTML(p)+(p.id==='handover'?'<div class="related"><a href="career.html#handover">관련 업무 기록</a></div>':'')+'</article>';
}
export function page(title,active,content,{ admin = false } = {}) {
  const menu=[['index.html','글'],['career.html','경력'],['archive.html','지난 글']].map(([path,name])=>'<a href="'+path+'"'+(active===name?' aria-current="page"':'')+'>'+name+'</a>').join('');
  return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#fcfcf9"><link rel="icon" href="data:,"><title>yellowbear.blog · '+escape(title)+'</title><link rel="stylesheet" href="journal.css"></head><body><a class="skip" href="#content">본문으로</a><header><div class="mast"><a class="name" href="index.html">yellowbear.blog</a><nav aria-label="주 메뉴">'+menu+'</nav></div></header><main id="content" tabindex="-1">'+content+'</main><footer>yellowbear.blog '+(admin?'<a href="/admin">관리자</a>':'<a href="write.html">글 올리기</a>')+'</footer></body></html>';
}
function categoryNav(names, current) {
  const links=[['index.html','전체',null],...names.map(n=>[categoryPath(n),n,n])];
  return '<nav class="categories" aria-label="카테고리">'+links.map(([path,name,key])=>'<a href="'+path+'"'+(key===current?' aria-current="page"':'')+'>'+escape(name)+'</a>').join('')+'</nav>';
}
export function buildPages(entries,options) {
  const posts=[...entries].sort((a,b)=>b.date.localeCompare(a.date));
  const names=[...new Set([...(options?.admin?['일','생활']:[]),...posts.map(p=>p.category)])];
  const pages=new Map();
  const rail=options?.admin && posts.length<2 ? '' : '<aside><h2>지난 글</h2><ul>'+posts.slice(1,4).map(p=>'<li><a href="'+postPath(p)+'">'+escape(p.title)+'</a></li>').join('')+'</ul><a class="subtle" href="archive.html">연도별로 보기</a></aside>';
  for(const name of [null,...names]) {
    const list=name===null?posts:posts.filter(p=>p.category===name);
    const articles=list.length?list.map(p=>article(p)).join(''):'<p class="empty">아직 공개된 글이 없습니다.</p>';
    const feed='<h1 class="sr">'+escape(name??'최근 글')+'</h1>'+categoryNav(names,name)+'<div class="layout"><div class="feed">'+articles+'</div>'+rail+'</div>';
    pages.set(name===null?'index.html':categoryPath(name),page(name??'글','글',feed,options));
  }
  for(const p of posts) {
    pages.set('post-'+p.id+'.html',page(p.title,'글','<div class="narrow feed single">'+article(p,true)+'<a href="index.html">글 목록</a></div>',options));
  }
  const years=[...new Set(posts.map(p=>p.date.slice(0,4)))];
  const archive=years.map(year=>'<section class="year"><h2>'+year+'</h2><ol>'+posts.filter(p=>p.date.startsWith(year)).map(p=>'<li><time datetime="'+p.date+'">'+p.date.slice(5).replace('-','.')+'</time><a href="'+postPath(p)+'">'+escape(p.title)+'</a></li>').join('')+'</ol></section>').join('');
  pages.set('archive.html',page('지난 글','지난 글','<div class="narrow"><h1>지난 글</h1>'+(archive||'<p>아직 공개된 글이 없습니다.</p>')+'</div>',options));
  return pages;
}
