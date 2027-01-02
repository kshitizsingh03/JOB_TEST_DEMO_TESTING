import {campus,query,queryOne,queryAll} from '../db.js';
import {ApiError} from '../lib/llm.js';

// SaaS-managed From addresses. Unassigned workspaces fall back to MAIL_FROM.
export async function assignedSender(product,slug=campus()){
  return (await queryOne('SELECT email FROM jr_control.sender_assign WHERE slug=$1 AND product=$2',[slug,product]))?.email||'';
}
// Client's own subject and opening text. Login details are always appended by the app.
export async function mailTemplate(kind,slug=campus()){
  return queryOne('SELECT subject,intro FROM jr_control.mail_templates WHERE slug=$1 AND kind=$2',[slug,kind]);
}
async function saveTemplate(b){
  const slug=String(b.slug||''),subject=String(b.subject||'').trim(),intro=String(b.intro||'').trim();
  if(!['admin','lms','job'].includes(b.kind)||!await queryOne('SELECT 1 FROM jr_control.clients WHERE slug=$1',[slug]))throw new ApiError(400,'Choose a client and mail type.');
  if(!subject&&!intro){await query('DELETE FROM jr_control.mail_templates WHERE slug=$1 AND kind=$2',[slug,b.kind]);return {ok:true}}
  if(!/^[\x20-\x7e]{3,150}$/.test(subject))throw new ApiError(400,'Subject: 3-150 plain English characters.');
  if(!intro||intro.length>2000)throw new ApiError(400,'Message: 1-2000 characters.');
  await query(`INSERT INTO jr_control.mail_templates(slug,kind,subject,intro) VALUES($1,$2,$3,$4)
    ON CONFLICT(slug,kind) DO UPDATE SET subject=excluded.subject,intro=excluded.intro`,[slug,b.kind,subject,intro]);
  return {ok:true};
}
export async function senderAction(b){
  if(b.action==='saveTemplate')return saveTemplate(b);
  const email=String(b.email||'').trim().toLowerCase();
  if(email&&!/^[a-z0-9.+_-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email))throw new ApiError(400,'Enter a valid sender email.');
  if(b.action==='addSender'){
    if(!email)throw new ApiError(400,'Enter a sender email.');
    await query('INSERT INTO jr_control.senders(email) VALUES($1) ON CONFLICT DO NOTHING',[email]);
  }else if(b.action==='removeSender'){
    await query('DELETE FROM jr_control.senders WHERE email=$1',[email]);
  }else{
    const slug=String(b.slug||'');
    if(!['job','lms'].includes(b.product)||!await queryOne('SELECT 1 FROM jr_control.clients WHERE slug=$1',[slug]))throw new ApiError(400,'Choose a client and product.');
    if(!email)await query('DELETE FROM jr_control.sender_assign WHERE slug=$1 AND product=$2',[slug,b.product]);
    else{
      if(!await queryOne('SELECT 1 FROM jr_control.senders WHERE email=$1',[email]))throw new ApiError(400,'Add this sender first.');
      await query(`INSERT INTO jr_control.sender_assign(slug,product,email) VALUES($1,$2,$3)
        ON CONFLICT(slug,product) DO UPDATE SET email=excluded.email`,[slug,b.product,email]);
    }
  }
  return {ok:true};
}
export async function senderView(){
  return {senders:(await queryAll('SELECT email FROM jr_control.senders ORDER BY email')).map(r=>r.email),
    templates:await queryAll('SELECT slug,kind,subject,intro FROM jr_control.mail_templates'),
    assigned:await queryAll('SELECT slug,product,email FROM jr_control.sender_assign')};
}
