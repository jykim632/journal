import { Buffer } from 'node:buffer';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { bodyHTML } from '../site.mjs';
import { normalizePost, validId, formatSource, parseSource, revision } from '../content.mjs';

const jwks = new Map();
function accessKeys(issuer) {
  if (!jwks.has(issuer)) jwks.set(issuer,createRemoteJWKSet(new URL('/cdn-cgi/access/certs',issuer)));
  return jwks.get(issuer);
}
export async function verifiedOwner(request, env, keySet=accessKeys) {
  const { ACCESS_TEAM, ACCESS_AUD, OWNER_EMAIL } = env;
  if (!/^[a-z\d-]+$/.test(ACCESS_TEAM ?? '') || !ACCESS_AUD || !OWNER_EMAIL) return 503;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return 401;
  const issuer = 'https://'+ACCESS_TEAM+'.cloudflareaccess.com';
  try {
    const { payload } = await jwtVerify(token,keySet(issuer),{
      issuer, audience:ACCESS_AUD, algorithms:['RS256'], requiredClaims:['exp','iat','sub']
    });
    return typeof payload.email === 'string' && payload.email.toLowerCase() === OWNER_EMAIL.trim().toLowerCase() ? 200 : 403;
  } catch {
    return 401;
  }
}

const privateHeaders = {
  'Cache-Control':'no-store',
  'X-Robots-Tag':'noindex, nofollow',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy':'no-referrer'
};
const json = (value,status=200) => Response.json(value,{status,headers:privateHeaders});
const problem = (message,status) => json({message},status);

async function requestJSON(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('전송할 글이 없습니다.');
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let length=0;
  let text='';
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      length+=value.byteLength;
      if (length>768 * 1024) {
        await reader.cancel();
        throw new Error('전송할 글의 크기가 너무 큽니다.');
      }
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

function github(env,id,transport) {
  const branch=env.GITHUB_BRANCH || 'main';
  const root=env.GITHUB_POSTS_DIR || 'posts';
  if (!root.split('/').every(segment=>/^[a-zA-Z0-9_-]+$/.test(segment))) throw new Error('Invalid posts directory');
  const url=new URL('https://api.github.com/repos/'+env.GITHUB_REPO+'/contents/'+root+'/'+encodeURIComponent(id)+'.md');
  const headers={Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json',
    'X-GitHub-Api-Version':'2022-11-28','User-Agent':'saisai-journal','Content-Type':'application/json'};
  return {
    async read() {
      const readURL=new URL(url);
      readURL.searchParams.set('ref',branch);
      const response=await transport(readURL,{headers,redirect:'manual'});
      if (response.status===404) return null;
      if (!response.ok) throw new Error('GitHub read failed ('+response.status+')');
      const entry=await response.json();
      if (entry.type!=='file' || entry.encoding!=='base64' || !entry.sha) throw new Error('Unexpected GitHub file response');
      const source=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(entry.content,'base64'));
      return { post:parseSource(id,source), source, sha:entry.sha };
    },
    async save(post,source,sha) {
      return transport(url,{method:'PUT',headers,redirect:'manual',body:JSON.stringify({
        message:(sha?'Update ':'Publish ')+post.id, content:Buffer.from(source,'utf8').toString('base64'),
        branch, ...(sha ? {sha} : {})
      })});
    }
  };
}

export function createApp({ adminHTML, adminJS, authorize=verifiedOwner, transport=fetch }) {
  return {
    async fetch(request,env) {
      const url=new URL(request.url);
      const path=url.pathname;
      if (path!=='/admin' && !path.startsWith('/admin/')) return env.ASSETS.fetch(request);

      const access=await authorize(request,env);
      if (access !== 200) {
        return problem(access===503?'관리자 인증 설정이 필요합니다.':'관리자 계정으로 로그인해 주세요.',access);
      }
      if (request.method==='GET' && (path==='/admin' || path==='/admin/')) {
        return new Response(adminHTML,{headers:{...privateHeaders,'Content-Type':'text/html; charset=utf-8'}});
      }
      if (request.method==='GET' && path==='/admin/client.mjs') {
        return new Response(adminJS,{headers:{...privateHeaders,'Content-Type':'text/javascript; charset=utf-8'}});
      }
      if (path!=='/admin/api/post') return problem('페이지를 찾을 수 없습니다.',404);
      if (!/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPO??'') || !env.GITHUB_TOKEN) {
        return problem('GitHub 발행 설정이 필요합니다. Worker의 GITHUB_REPO와 GITHUB_TOKEN을 확인해 주세요.',503);
      }

      let post, expected;
      const id=url.searchParams.get('id');
      if (!validId(id)) return problem('글 주소를 확인해 주세요.',400);
      if (request.method==='POST') {
        if (request.headers.get('Origin')!==url.origin) return problem('관리자 화면에서 다시 시도해 주세요.',403);
        if (request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return problem('지원하는 요청 형식은 JSON입니다.',415);
        try {
          const form=await requestJSON(request);
          expected=form.sha;
          if (expected!==null && (typeof expected!=='string' || !/^[a-f0-9]{40}$/.test(expected))) throw new Error('먼저 최신 글을 확인해 주세요.');
          post=normalizePost({...form,id});
          bodyHTML(post);
        } catch (error) {
          return problem(error instanceof SyntaxError?'전송한 글을 읽을 수 없습니다.':error.message,400);
        }
      } else if (request.method!=='GET') {
        return problem('지원하지 않는 요청입니다.',405);
      }
      try {
        const repo=github(env,id,transport);
        const stored=await repo.read();
        if (!post) {
          return json(stored ? {sha:stored.sha,title:stored.post.title,category:stored.post.category,date:stored.post.date} : {sha:null});
        }
        const source=formatSource(post);
        const version=await revision(post);
        const result={id,version};
        if (stored?.source===source) return json(result);
        if (expected!==(stored?.sha??null)) return problem('다른 곳에서 글이 바뀌었습니다. 파일을 다시 선택해 최신 버전을 확인해 주세요.',409);
        const response=await repo.save(post,source,stored?.sha);
        if (response.status===409 || response.status===422) {
          const latest=await repo.read();
          if (latest?.source===source) return json(result);
          if ((latest?.sha??null)!==expected) return problem('저장 도중 글이 바뀌었습니다. 파일을 다시 선택해 주세요.',409);
        }
        if (!response.ok) throw new Error('GitHub write failed ('+response.status+')');
        return json(result,201);
      } catch (error) {
        console.error(JSON.stringify({event:'journal_storage_error',message:error.message}));
        return problem('GitHub 저장 상태를 확인할 수 없습니다. 이 화면에서 다시 시도해 주세요.',502);
      }
    }
  };
}
