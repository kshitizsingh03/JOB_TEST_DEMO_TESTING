import {assignedSender,mailTemplate} from './senders.js';
import bcrypt from 'bcryptjs';
import {randomBytes} from 'node:crypto';
import {campus,inCampus,inTransaction,query,queryOne,newId} from '../db.js';
import {check,OWNER} from './platform.js';
import {createSession} from '../lib/auth.js';

const products=['Job Ready','LMS','CRM','CMS','Custom software'];
export function sale(b){
  const services=products.filter(p=>Array.isArray(b.services)&&b.services.includes(p));
  check(services.length&&services.length===b.services.length,'Choose the services purchased.');
  const reference=String(b.reference||'').trim().toUpperCase();
  check(/^[A-Z0-9_./-]{3,80}$/.test(reference),'Enter a unique receipt or transaction reference.');
  check(/^\d{1,8}(\.\d{1,2})?$/.test(String(b.paid))&&Number(b.paid)>0,'Enter the amount received in rupees.');
  check(['UPI','Bank transfer','Card','Cash','Other'].includes(b.method),'Select a payment method.');
  const day=new Date(b.paidOn+'T00:00:00Z');
  check(Number.isFinite(+day)&&day.toISOString().slice(0,10)===b.paidOn&&b.paidOn<=new Date(Date.now()+19800000).toISOString().slice(0,10),'Check the payment date.');
  return {services,reference,method:b.method,paidOn:b.paidOn,paise:Math.round(Number(b.paid)*100),notes:String(b.notes||'').trim().slice(0,400)};
}

export async function activateSale(slug,b){
  const record=sale(b);
  check(!await queryOne("SELECT 1 FROM jr_control.clients WHERE purchase->>'reference'=$1",[record.reference]),'Receipt reference already recorded.',409);
  await query("UPDATE workspace_products SET status='locked',purchased_at=NULL WHERE workspace_id='default'");
  for(const name of record.services){
    await query(`INSERT INTO workspace_products(id,workspace_id,product_name,status,purchased_at)
      VALUES($1,'default',$2,'active',now()) ON CONFLICT(workspace_id,product_name)
      DO UPDATE SET status='active',purchased_at=now(),expires_at=NULL,updated_at=now()`,[newId(),name]);
  }
  await query("UPDATE jr_control.clients SET purchase=$2,invite_status='Pending' WHERE slug=$1",[slug,JSON.stringify(record)]);
}

// Run only after the workspace transaction commits. No raw passwords in the database.
export async function inviteAdmin(actor,slug,send=fetch){
  check(actor.owner&&actor.email===OWNER&&campus()==='main'&&slug!=='main','Owner only.',403);
  return inCampus(slug,async()=>{
    const code=randomBytes(18).toString('base64url');
    const hash=await bcrypt.hash(code,12);
    const row=await queryOne(`UPDATE jr_control.clients c SET invite_hash=$2,invite_until=now()+interval '24 hours',
      invite_status='Sending' WHERE slug=$1 AND purchase IS NOT NULL AND EXISTS
      (SELECT 1 FROM users u WHERE u.email=c.contact AND u.active AND u.role='super_admin')
      RETURNING contact,purchase`,[slug,hash]);
    check(row,'Eligible client administrator unavailable.',404);
    let status='Delivery failed';
    try{
      const {BASE_URL,RESEND_API_KEY}=process.env;
      const MAIL_FROM=await assignedSender(row.purchase.services.includes('Job Ready')?'job':'lms',slug)||process.env.MAIL_FROM;
      if(!RESEND_API_KEY||!MAIL_FROM||!BASE_URL)status='Configure sender';
      else{
        const domain=(await queryOne('SELECT domain FROM jr_control.clients WHERE slug=$1',[slug]))?.domain;
        const origin=new URL(domain?'https://'+domain:BASE_URL);
        if(origin.protocol!=='https:')throw Error();
        const url=origin.origin+'/c/'+slug+'/admin/login#invite';
        const custom=await mailTemplate('admin',slug);
        const response=await send('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),
          headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json'},
          body:JSON.stringify({from:MAIL_FROM,to:[row.contact],subject:custom?.subject||'Your SkillFlow admin workspace',
            text:[...(custom?[custom.intro,'']:[]),'Your services: '+row.purchase.services.join(', '),'Login: '+url,'ID: '+row.contact,
            'Temporary password: '+code,'Use once within 24 hours. Use Google with this address for future visits.',
            'Never share your password. If unexpected, contact your service provider.'].join('\n')})});
        if(response.ok)status='Sent';
      }
    }catch{/* Owner can retry without recording another payment. */}
    await query(`UPDATE jr_control.clients SET invite_status=$3,
      invite_hash=CASE WHEN $3='Sent' THEN invite_hash END WHERE slug=$1 AND invite_hash=$2`,[slug,hash,status]);
    return {status};
  });
}

export async function redeemAdmin({email,password}){
  const slug=campus(),invalid='Invitation expired or invalid. Request another invitation.';
  check(slug!=='main'&&typeof password==='string'&&password.length===24,invalid,401);
  return inTransaction(async()=>{
    const row=await queryOne(`SELECT c.invite_hash,u.id,u.email FROM jr_control.clients c
      JOIN users u ON u.email=c.contact WHERE c.slug=$1 AND c.contact=$2 AND c.invite_until>now()
      AND c.invite_status='Sent' AND u.active AND u.role='super_admin' FOR UPDATE OF c,u`,
      [slug,String(email).trim().toLowerCase()]);
    check(row?.invite_hash&&await bcrypt.compare(password,row.invite_hash),invalid,401);
    await query("UPDATE jr_control.clients SET invite_hash=NULL,invite_until=NULL,invite_status='Used' WHERE slug=$1",[slug]);
    return createSession(row.id,false,row.email,'admin');
  });
}
