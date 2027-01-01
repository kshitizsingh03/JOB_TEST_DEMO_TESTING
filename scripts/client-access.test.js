import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {createSession} from "../server/lib/auth.js";
import {setPoolForTests,runMigrations,inCampus,queryOne} from '../server/db.js';
import {ownerAction,ownerView,OWNER} from '../server/services/platform.js';
import {sale,inviteAdmin,redeemAdmin} from '../server/services/clientInvite.js';
import {getAdminBillingState,addAdminByEmail,removeAdminById} from '../server/services/adminService.js';

test('Paid products, invite failure, retry, rotation and single use',async t=>{
  const db=new PGlite();
  setPoolForTests(db);
  t.after(()=>db.close());
  await runMigrations();
  const owner={owner:true,email:OWNER};
  const input={action:'create',slug:'acme',name:'Acme',email:'admin@example.test',
    paid:'500.25',paidOn:'2025-01-01',method:'UPI',reference:'TX001',services:['LMS']};
  assert.throws(()=>sale({...input,paid:'-42'}));
  assert.throws(()=>sale({...input,services:[]}));
  await ownerAction(owner,input);
  const client=(await ownerView()).clients.find(c=>c.slug==='acme');
  assert.equal(client.purchase.paise,50025);
  assert.equal(Number(client.balance),0);
  assert.equal(client.invite_hash,undefined);
  assert.deepEqual((await inCampus('acme',()=>getAdminBillingState())).activeProducts,['LMS']);
  await assert.rejects(ownerAction(owner,{...input,slug:'second'}),/already recorded/);
  await assert.rejects(inviteAdmin({},'acme'),/Owner/);
  Object.assign(process.env,{BASE_URL:'https://portal.example.test',RESEND_API_KEY:'mock',MAIL_FROM:'office@example.test'});
  const issue=async()=>{
    let password;
    const delivery=await inviteAdmin(owner,'acme',async(_,req)=>{
      const msg=JSON.parse(req.body);
      assert.deepEqual(msg.to,[input.email]);
      assert.ok(msg.text.includes('/c/acme/admin/login#invite'));
      password=msg.text.match(/Temporary password: (\S+)/)[1];
      return {ok:true};
    });
    assert.equal(delivery.status,'Sent');
    return {password,email:input.email};
  };
  assert.equal((await inviteAdmin(owner,'acme',async()=>({ok:false}))).status,'Delivery failed');
  const first=await issue(),second=await issue();
  const billing=await inCampus("acme",async()=> (await import("../server/services/checkout.js")).billingView());
  assert.equal(billing.invite_hash,undefined);
  assert.equal(billing.purchase,undefined);
  await assert.rejects(redeemAdmin(second));
  await inCampus('acme',async()=>{
    await assert.rejects(redeemAdmin(first));
    assert.equal((await redeemAdmin(second)).portal,'admin');
    await assert.rejects(redeemAdmin(second));
    assert.equal((await queryOne('SELECT count(*)::int AS n FROM sessions')).n,1);
    const manager=await queryOne("SELECT * FROM users WHERE role='super_admin'");
    await addAdminByEmail(manager,'staff@example.test');
    const staff=await queryOne("SELECT * FROM users WHERE role='admin'");
    await createSession(staff.id,false,staff.email,'admin');
    await assert.rejects(removeAdminById(staff,manager.id));
    await assert.rejects(removeAdminById(manager,manager.id));
    await removeAdminById(manager,staff.id);
    assert.equal((await queryOne('SELECT active FROM users WHERE id=$1',[staff.id])).active,false);
    assert.equal(await queryOne('SELECT * FROM sessions WHERE user_id=$1',[staff.id]),null);
  });
});
