import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApp, verifiedOwner } from '../worker/app.mjs';
import { parseSource, revision } from '../content.mjs';

const origin='https://journal.example.test';
const fileId='새-글';
const path='/admin/api/post?id='+encodeURIComponent(fileId);
const owner='owner@example.test';
const env={OWNER_EMAIL:owner, ACCESS_TEAM:'journal-test', ACCESS_AUD:'test-audience',
  GITHUB_TOKEN:'test-only', GITHUB_REPO:'owner/test-repo',
  ASSETS:{fetch:request=>new Response(new URL(request.url).pathname)}};
const keys=await generateKeyPair('RS256');
const keySet=createLocalJWKSet({keys:[await exportJWK(keys.publicKey)]});
const issuer='https://journal-test.cloudflareaccess.com';
const token=(email=owner,aud=env.ACCESS_AUD,exp='2m')=>new SignJWT({email}).setProtectedHeader({alg:'RS256'})
  .setIssuer(issuer).setAudience(aud).setSubject('subject').setIssuedAt().setExpirationTime(exp).sign(keys.privateKey);
const ownerToken=await token();
const form={sha:null,title:'새 글',category:'생활',date:'2026-11-29',markdown:'**본문**'};
function request(path, jwt, data) {
  return new Request(origin+path,{
    ...(jwt?{headers:{'Cf-Access-Jwt-Assertion':jwt}}:{}),
    ...(data?{method:'POST',body:JSON.stringify(data),headers:{
      ...(jwt?{'Cf-Access-Jwt-Assertion':jwt}:{}),Origin:origin,'Content-Type':'application/json'
    }}:{})
  });
}
function mock() {
  let record;
  let writes=0;
  const app=createApp({
    adminHTML:'<h1>글 발행</h1>',
    adminJS:'export {}',
    authorize:(request,env)=>verifiedOwner(request,env,()=>keySet),
    transport:async(url,options)=>{
      assert.match(url.pathname,/\/contents\/posts\//);
      assert.equal(options.redirect,'manual');
      if (options.method==='PUT') {
        const data=JSON.parse(options.body);
        assert.equal(data.sha,record?.sha);
        writes++;
        record={type:'file',encoding:'base64',content:data.content,sha:String(writes).padStart(40,'0')};
        return Response.json({}, {status:201});
      }
      return record?Response.json(record):new Response(null,{status:404});
    }
  });
  return {fetch:req=>app.fetch(req,env),writes:()=>writes};
}

test('static and admin paths enforce a signed token for exactly the owner',async()=>{
  const app=mock();
  assert.equal(await (await app.fetch(request('/'))).text(),'/');
  for (const route of ['/admin','/admin/client.mjs',path]) {
    assert.equal((await app.fetch(request(route))).status,401);
    assert.equal((await app.fetch(request(route,await token('other@example.test')))).status,403);
    assert.equal((await app.fetch(request(route,await token(owner,'different-audience')))).status,401);
    assert.equal((await app.fetch(request(route,await token(owner,env.ACCESS_AUD,'1 second ago')))).status,401);
  }
  assert.equal((await app.fetch(request('/admin',ownerToken))).headers.get('Cache-Control'),'no-store');
  assert.equal((await app.fetch(request('/admin',ownerToken))).status,200);
});

test('publishes UTF-8 Markdown idempotently and blocks stale overwrite',async()=>{
  const app=mock();
  assert.deepEqual(await (await app.fetch(request(path,ownerToken))).json(),{sha:null});
  assert.equal((await app.fetch(request(path,ownerToken,{...form,date:'2026-02-30'}))).status,400);
  assert.equal((await app.fetch(request(path,ownerToken,{...form,markdown:'![그림](local.png)'}))).status,400);
  const invalidOrigin=request(path,ownerToken,form);
  invalidOrigin.headers.set('Origin','https://unrelated.example.test');
  assert.equal((await app.fetch(invalidOrigin)).status,403);
  const first=await app.fetch(request(path,ownerToken,form));
  assert.equal(first.status,201);
  const result=await first.json();
  assert.deepEqual(result,{id:fileId,version:await revision({id:fileId,...form})});
  assert.deepEqual(await (await app.fetch(request(path,ownerToken,form))).json(),result);
  assert.equal(app.writes(),1);

  const {sha}=await (await app.fetch(request(path,ownerToken))).json();
  assert.equal((await app.fetch(request(path,ownerToken,{...form,sha,title:'수정한 글'}))).status,201);
  assert.equal((await app.fetch(request(path,ownerToken,{...form,sha,title:'다른 탭에서 수정'}))).status,409);
  assert.equal(app.writes(),2);
});

test('sample source preserves the sample marker',()=>{
  const sample=parseSource('sample','---\n{"title":"예시","category":"생활","date":"2026-11-29","sample":true}\n---\n본문');
  assert.equal(sample.sample,true);
});
