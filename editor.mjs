import { bodyHTML, buildPages, readMarkdown } from './site.mjs';

const get = id => document.getElementById(id);
const form = get('form');
const fileInput = get('file');
const pending = new Map();
let published = [];
let draft;
let reading = 0;
let exporting = false;
let ready = false;
let saved = false;
fileInput.disabled = true;

async function request(path) {
  const response = await fetch(path, {cache:'no-cache'});
  if (!response.ok) throw new Error(path+' 파일을 읽을 수 없습니다.');
  return response;
}
const posts = () => {
  const merged = new Map(published.map(post => [post.id, post]));
  for (const post of pending.values()) merged.set(post.id, post);
  return [...merged.values()];
};
function refresh() {
  const all = posts();
  get('count').textContent = '사이트 전체 '+all.length+'편 · 이번에 추가하거나 수정한 글 '+pending.size+'편';
  get('known-categories').replaceChildren();
  for (const name of new Set(all.map(p=>p.category))) {
    const option = document.createElement('option');
    option.value = name;
    get('known-categories').append(option);
  }
  get('changes').replaceChildren(...Array.from(pending.values(), p=>{
    const li=document.createElement('li');
    li.textContent=p.title+' · '+p.category;
    return li;
  }));
  get('download').disabled = !ready || exporting || !!draft || reading!==0;
  fileInput.disabled = !ready || exporting;
}

function localDate() {
  const now=new Date();
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
let selection = 0;
fileInput.addEventListener('change', async () => {
  const token = ++selection;
  const file = fileInput.files[0];
  draft = undefined;
  form.hidden = true;
  reading = token;
  get('status').textContent = '';
  refresh();
  try {
    if (!file) return;
    const parsed = readMarkdown(await file.text(),file.name);
    if (token!==selection) return;
    const previous = posts().find(p=>p.id===parsed.id);
    get('preview-body').innerHTML = bodyHTML(parsed);
    draft = parsed;
    get('title').value = parsed.title;
    get('preview-title').textContent = parsed.title;
    get('category').value = previous?.category ?? '생활';
    get('date').value = previous?.date ?? localDate();
    get('add').textContent = previous ? '같은 주소의 글을 이 내용으로 교체' : '내보낼 글에 추가';
    form.hidden = false;
  } catch (error) {
    if (token===selection) get('status').textContent = error.message;
  } finally {
    if (token===selection) { reading=0; refresh(); }
  }
});
get('title').addEventListener('input',()=>{get('preview-title').textContent=get('title').value;});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!draft) return;
  const title=get('title').value.trim();
  const category=get('category').value.trim();
  if (!title || !category) { get('status').textContent='제목과 카테고리를 입력해 주세요.'; return; }
  pending.set(draft.id,{...draft,title,category,date:get('date').value});
  saved=false;
  draft=undefined;
  form.hidden=true;
  fileInput.value='';
  refresh();
  get('status').textContent='“'+title+'”을 내보낼 목록에 담았습니다.';
});
window.addEventListener('beforeunload',event=>{
  if (draft || (pending.size && !saved)) { event.preventDefault(); event.returnValue=''; }
});

const files = ['journal.css','career.html','write.html','editor.mjs','site.mjs',
  'vendor/markdown-it.mjs','vendor/markdown-it.LICENSE','vendor/fflate.js','vendor/fflate.LICENSE','assets/bread.jpg'];
get('download').addEventListener('click', async () => {
  if (exporting || draft) return;
  exporting=true;
  refresh();
  get('status').textContent='정적 페이지를 만드는 중입니다.';
  try {
    const all=posts();
    const pack=Object.create(null);
    const assets=await Promise.all(files.map(async path=>[path,new Uint8Array(await (await request(path)).arrayBuffer())]));
    for (const [path,bytes] of assets) pack[path]=bytes;
    const encoder=new TextEncoder();
    for (const [path,html] of buildPages(all)) pack[path]=encoder.encode(html);
    pack['posts.json']=encoder.encode(JSON.stringify(all,null,2));
    const bytes=window.fflate.zipSync(pack,{level:4});
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}));
    const anchor=document.createElement('a');
    anchor.href=url;
    anchor.download='yellowbear.blog-'+localDate()+'.zip';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    saved=true;
    get('status').textContent='ZIP 다운로드를 시작했습니다. 글 '+all.length+'편을 포함했습니다.';
  } catch (error) {
    get('status').textContent='내보내지 못했습니다. '+error.message;
  } finally {
    exporting=false;
    refresh();
  }
});
try {
  published = await (await request('posts.json')).json();
  ready=true;
  refresh();
} catch (error) {
  get('status').textContent='기존 글을 불러오지 못했습니다. 페이지를 새로고침해 주세요. '+error.message;
}
