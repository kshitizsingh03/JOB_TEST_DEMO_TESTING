import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {setPoolForTests,runMigrations,inCampus,queryOne} from '../server/db.js';
import {ownerAction,ownerView,OWNER} from '../server/services/platform.js';
import {inviteAdmin} from '../server/services/clientInvite.js';
import {mailProfile} from '../server/services/campusMail.js';

test('SaaS senders per client and product; new workspace is empty',async t=>{
  const db=new PGlite();setPoolForTests(db);t.after(()=>db.close());
  await runMigrations();
  Object.assign(process.env,{BASE_URL:'https://portal.example.test',RESEND_API_KEY:'mock',MAIL_FROM:'default@example.test'});
  const owner={owner:true,email:OWNER};
  await ownerAction(owner,{action:'create',slug:'acme',name:'Acme',email:'admin@example.test',paid:'100',paidOn:'2025-01-01',method:'UPI',reference:'TX1',services:['LMS']});
  for(const table of ['admin_batches','lms_program','lms_batch','lms_member'])
    assert.equal((await inCampus('acme',()=>queryOne('SELECT count(*)::int AS n FROM '+table))).n,0,table);
  for(const email of ['lms@example.test','job@example.test'])await ownerAction(owner,{action:'addSender',email});
  await assert.rejects(ownerAction(owner,{action:'assignSender',slug:'acme',product:'lms',email:'x@example.test'}));
  await ownerAction(owner,{action:'assignSender',slug:'acme',product:'lms',email:'lms@example.test'});
  const user={id:'00000000-0000-4000-8000-0000000000aa',email:'admin@example.test'};
  await inCampus('acme',async()=>{
    assert.equal((await mailProfile(user,'lms')).from,'lms@example.test');
    assert.equal((await mailProfile(user,'job')).from,undefined);
  });
  await ownerAction(owner,{action:'saveTemplate',slug:'acme',kind:'admin',subject:'Welcome to Acme',intro:'Hello Acme team'});
  let sent;
  let from;
  await inviteAdmin(owner,'acme',async(_,r)=>{sent=JSON.parse(r.body);from=sent.from;return {ok:true}});
  assert.equal(from,'lms@example.test');
  assert.equal(sent.subject,'Welcome to Acme');
  assert.match(sent.text,/^Hello Acme team[\s\S]*Temporary password/);
  await ownerAction(owner,{action:'removeSender',email:'lms@example.test'});
  assert.equal((await ownerView()).assigned.length,0);
});

test('client domain maps to one workspace only',async t=>{
  const {setDomain,clientByDomain}=await import('../server/services/domains.js');
  const db=new PGlite();setPoolForTests(db);t.after(()=>db.close());
  await runMigrations();
  process.env.BASE_URL='https://portal.example.test';
  for(const [slug,reference] of [['one','R001'],['two','R002']])
    await ownerAction({owner:true,email:OWNER},{action:'create',slug,name:slug,email:slug+'@example.test',paid:'100',paidOn:'2025-01-01',method:'UPI',reference,services:['LMS']});
  await setDomain({slug:'one',domain:'Learn.One-Client.com'});
  assert.equal((await clientByDomain('learn.one-client.com:443')).slug,'one');
  await assert.rejects(setDomain({slug:'two',domain:'learn.one-client.com'}));
  await assert.rejects(setDomain({slug:'two',domain:'portal.example.test'}));
  assert.equal(await clientByDomain('other.example.com'),null);
});
