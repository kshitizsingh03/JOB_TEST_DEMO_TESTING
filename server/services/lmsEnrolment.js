import {query,queryOne,queryAll,inCampus} from '../db.js';
import {assertWorkspaceProductAccess} from './adminService.js';
import {check} from './platform.js';
import {id,found,activeBatches} from './lmsLearning.js';
import {mailProfile,sendLmsInvite} from './campusMail.js';

// Called in the admin save transaction. Retain receipts and the delivery ledger.
export async function deleteLearner(x){
  const member=id(x.member);
  const row=found(await queryOne(`SELECT email FROM lms_member WHERE id=$1 AND batch=$2
    AND batch IN (${activeBatches}) FOR UPDATE`,[member,id(x.batch)]));
  check(x.confirmEmail===row.email,'Learner changed. Open the enrolment again.',409);
  await query('UPDATE lms_credential SET code_hash=NULL,valid_until=NULL,pending_member=NULL WHERE pending_member=$1',[member]);
  // Preserve other students' replies, even when the removed learner started the thread.
  await query(`UPDATE lms_discussion SET parent=NULL WHERE member<>$1
    AND parent IN (SELECT id FROM lms_discussion WHERE member=$1)`,[member]);
  await query('DELETE FROM lms_member WHERE id=$1',[member]);
  const other=await queryOne(`SELECT count(*)::int AS total,count(*) FILTER (WHERE NOT suspended)::int AS active
    FROM lms_member WHERE lower(email)=lower($1) AND batch IN (${activeBatches})`,[row.email]);
  if(!other.total)await query('DELETE FROM lms_credential WHERE email=lower($1)',[row.email]);
  if(!other.active)await query('DELETE FROM lms_session WHERE lower(email)=lower($1)',[row.email]);
  return {id:member};
}

export function canSend(profile){
  return profile.sender==='gmail'?!!(profile.gmailReady&&profile.gmail):!!(profile.platformReady&&profile.credits>0);
}

const eligible=` FROM lms_invite_queue q JOIN lms_member m ON m.id=q.member
  WHERE q.actor=$1 AND NOT m.suspended AND m.batch IN (${activeBatches}) AND q.attempts<3`;
export async function pendingCount(actor){
  return (await queryOne('SELECT count(*)::int AS n'+eligible,[actor])).n;
}

// The member UUID doubles as the stable provider request ID for initial delivery.
// A retry after a browser disconnect sees either the committed receipt or a pending row.
export async function dispatchInvite(user,fetcher,member=null){
  const profile=await mailProfile(user,'lms');
  if(!canSend(profile))return {pending:true,needsSender:true};
  const job=await queryOne(`SELECT q.member${eligible} AND q.retry_at<=now()
    AND ($2::uuid IS NULL OR q.member=$2) ORDER BY q.created LIMIT 1`,[user.id,member]);
  if(!job)return {idle:true};
  try{
    return await sendLmsInvite(user,job.member,job.member,fetcher,true);
  }catch{
    const updated=await queryOne(`UPDATE lms_invite_queue SET attempts=attempts+1,
      retry_at=now()+interval '2 minutes' WHERE member=$1 AND actor=$2 AND retry_at<=now() RETURNING attempts`,
      [job.member,user.id]);
    return {pending:true,failed:updated?.attempts>=3};
  }
}

// Fallback for when a sender becomes available while the admin dashboard is closed.
export async function retryInvites(fetcher){
  const result={sent:0,errors:0};
  const deadline=Date.now()+35000;
  const scopes=await queryAll('SELECT slug FROM jr_control.clients WHERE NOT paused ORDER BY slug');
  for(const {slug} of scopes){
    if(Date.now()>deadline)break;
    try{
      await inCampus(slug,async()=>{
        const jobs=await queryAll(`SELECT u.id,u.name,u.email,q.member FROM lms_invite_queue q
          JOIN users u ON u.id=q.actor JOIN lms_member m ON m.id=q.member
          WHERE u.active AND u.role IN ('admin','super_admin') AND NOT m.suspended
          AND q.retry_at<=now() AND q.attempts<3 ORDER BY q.created LIMIT 20`);
        if(!jobs.length)return;
        await assertWorkspaceProductAccess('LMS');
        for(const job of jobs){
          if(Date.now()>deadline)break;
          const delivery=await dispatchInvite(job,fetcher,job.member);
          if(delivery.sent)result.sent++;
          if(delivery.failed)result.errors++;
        }
      });
    }catch{result.errors++}
  }
  return result;
}
