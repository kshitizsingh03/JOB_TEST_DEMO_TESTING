import {campus,query,queryOne,queryAll} from '../db.js';
import {ApiError} from '../lib/llm.js';

// SaaS-managed From addresses. Unassigned workspaces fall back to MAIL_FROM.
export async function assignedSender(product,slug=campus()){
  return (await queryOne('SELECT email FROM jr_control.sender_assign WHERE slug=$1 AND product=$2',[slug,product]))?.email||'';
}
export async function senderAction(b){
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
    assigned:await queryAll('SELECT slug,product,email FROM jr_control.sender_assign')};
}
