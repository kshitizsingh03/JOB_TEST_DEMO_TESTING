import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {PGlite} from '@electric-sql/pglite';
import {databaseOptions, query, runMigrations, setPoolForTests, newId} from '../server/db.js';
import {apiOrigin,apiUrl} from '../src/services/apiUrl.js';
import {origins,handleCors,loginDestination} from '../server/origins.js';
import {createSession} from '../server/lib/auth.js';
import {handleApiRequest,ensureBootstrapReady} from '../server/httpHandler.js';

const web='https://app.skillflow.test',api='https://api.skillflow.test';
Object.assign(process.env, {BASE_URL:web,API_BASE_URL:api,ADMIN_EMAIL:'test@example.test',ADMIN_PASSWORD:newId(),
  GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',CRON_SECRET:newId(),DATABASE_URL:'postgres://offline.test/test',
  LLM_API_KEY:'test',LLM_BASE_URL:'https://offline.test',LLM_MODEL:'test'});

test('Build API origin and web return URLs stay separate',()=>{
  assert.equal(apiOrigin(api+'/'),api);
  assert.throws(()=>apiOrigin(api+'/api'));
  assert.throws(()=>apiOrigin('http://api.skillflow.test'));
  assert.throws(()=>apiUrl('https://other.test'));
  assert.deepEqual(origins(),{web,api});
  assert.throws(()=>origins({BASE_URL:'https://main.example.amplifyapp.com',API_BASE_URL:api}));
  assert.equal(loginDestination('/c/west/learn?choose=1'),web+'/c/west/learn?choose=1');
  assert.equal(loginDestination('https://accounts.google.com/'),'https://accounts.google.com/');
});

test('EC2 uses loopback while RDS verifies its certificate',()=>{
  assert.equal(databaseOptions('postgres://127.0.0.1/jobready',{}).ssl,false);
  const opts=databaseOptions('postgres://localhost:pw@db.example.test/jobready?sslmode=require',{PG_CA_PEM:'one\\ntwo'});
  assert.deepEqual(opts.ssl,{rejectUnauthorized:true,ca:'one\ntwo'});
  assert.ok(!opts.connectionString.includes('sslmode'));
  assert.throws(()=>databaseOptions('postgres://db.example.test/jobready?sslmode=disable'));
});

test('Credentialed preflight is restricted to the configured website',async t=>{
  const server=createServer(handleCors);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const send=origin=>fetch('http://127.0.0.1:'+server.address().port+'/api/student/lms',{
    method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'X-Campus,X-Portal,X-CSRF-Token'}});
  const r=await send(web);
  assert.equal(r.status,204);
  assert.equal(r.headers.get('access-control-allow-origin'),web);
  assert.equal(r.headers.get('access-control-allow-credentials'),'true');
  assert.match(r.headers.get('access-control-allow-headers'),/X-CSRF-Token/);
  assert.equal((await send('https://other.skillflow.test')).status,403);
});

test('Split API Google callback, secure session, LMS bootstrap and CSRF logout',async t=>{
  const db=new PGlite();
  setPoolForTests(db);
  t.after(()=>db.close());
  assert.equal((await runMigrations()).applied.length,23);
  await ensureBootstrapReady();
  await query("INSERT INTO workspace_products(id,workspace_id,product_name,status) VALUES($1,'default','LMS','active')",[newId()]);
  const server=createServer((req,res)=>{
    req.headers['x-forwarded-host']='api.skillflow.test';
    req.headers['x-forwarded-proto']='https';
    if(!handleCors(req,res))return handleApiRequest(req,res,{exchangeGoogleCode:async()=>({
      email:'test@example.test',name:'Demo',sub:'demo'
    })});
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const send=(path,headers={},method='GET')=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,
    {method,redirect:'manual',headers:{origin:web,...headers}});
  const start=await send('auth/google/start?portal=admin&campus=main');
  const url=new URL(start.headers.get('location'));
  assert.equal(url.searchParams.get('redirect_uri'),api+'/api/auth/google/callback');
  const pin=start.headers.getSetCookie()[0].split(';')[0];
  const callback=await send('auth/google/callback?'+new URLSearchParams({state:url.searchParams.get('state'),code:'demo'}),{cookie:pin});
  assert.equal(callback.headers.get('location'),web+'/enter');
  assert.match(callback.headers.getSetCookie()[0],/HttpOnly.*SameSite=Lax.*Secure/);
  const {sessionToken,csrfToken}=await createSession(null,false,'test@example.test','learn','demo');
  const headers={cookie:'jr_session_learn_main='+sessionToken,'x-portal':'learn','x-campus':'main'};
  const load=await send('student/lms',headers);
  assert.equal(load.headers.get('access-control-allow-origin'),web);
  const data=await load.json();
  assert.equal(data.csrfToken,csrfToken);
  assert.equal((await send('auth/logout',headers,'POST')).status,403);
  assert.equal((await send('auth/logout',{...headers,'x-csrf-token':data.csrfToken},'POST')).status,200);
  assert.equal((await send('student/lms',headers)).status,401);
});

test('Amplify clients send the correct campus, API credentials and LMS CSRF token',async t=>{
  const {mkdtemp,readFile,writeFile,mkdir,rm}=await import('node:fs/promises');
  const {pathToFileURL}=await import('node:url');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'jr-aws-client-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,'package.json'),'{"type":"module"}');
  for(const folder of ['services','lms'])await mkdir(join(dir,folder));
  for(const file of ['services/apiClient.js','services/apiUrl.js','services/campus.js','lms/client.js','services/resumeApi.js']){
    const raw=await readFile(new URL('../src/'+file,import.meta.url),'utf8');
    await writeFile(join(dir,file),raw.replaceAll('import.meta.env?.VITE_API_URL',JSON.stringify(api)));
  }
  const location={origin:web,pathname:'/c/west/learn'};
  globalThis.window={location};
  globalThis.location=location;
  t.after(()=>{delete globalThis.window;delete globalThis.location});
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,options});
    return Response.json({ok:true,csrfToken:'token',courses:[]});
  });
  const {learning}=await import(pathToFileURL(join(dir,'lms/client.js')));
  await learning.load();
  await learning.complete('demo','lesson');
  assert.equal(learning.login,api+'/api/auth/google/start?campus=west&portal=learn');
  assert.match(learning.media('id'),/^https:\/\/api\.skillflow\.test\/api\/student\/lms\/media\?campus=west/);
  assert.equal(calls[1].options.headers['X-CSRF-Token'],'token');
  assert.equal(calls[1].options.headers['X-Portal'],'learn');
  location.pathname='/c/west/admin';
  const {apiFetch}=await import(pathToFileURL(join(dir,'services/apiClient.js')));
  await apiFetch('/api/auth/me');
  await apiFetch('/api/admin/billing',{method:'POST',body:'{}'});
  assert.equal(calls[3].options.headers['X-Portal'],'admin');
  assert.equal(calls[3].options.headers['X-CSRF-Token'],'token');
  location.pathname='/c/west/resume';
  await apiFetch('/api/auth/me');
  const {importResumePdf,scoreResumeLocally}=await import(pathToFileURL(join(dir,'services/resumeApi.js')));
  await importResumePdf(new File(['%PDF-'], 'demo.pdf', {type:'application/pdf'}));
  await scoreResumeLocally({}, {});
  assert.equal(calls[5].url,api+'/api/resume/import');
  assert.equal(calls[5].options.headers['X-CSRF-Token'],'token');
  assert.equal(calls[6].url,api+'/api/resume/score');
  for(const {url,options} of calls){
    assert.ok(url.startsWith(api+'/api/'));
    assert.equal(options.credentials,'include');
    assert.equal(options.headers['X-Campus'],'west');
  }
});
