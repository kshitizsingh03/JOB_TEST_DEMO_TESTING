import {loadServerEnv} from '../server/env.js';
loadServerEnv();
const {CRON_SECRET,PORT,API_PORT} = process.env;
if (!CRON_SECRET) throw new Error('Set CRON_SECRET on the server');
const result = await fetch('http://127.0.0.1:' + Number(PORT || API_PORT || 3001) + '/api/cron/lms-invites', {
  redirect:'error', headers:{Authorization:'Bearer '+CRON_SECRET}, signal:AbortSignal.timeout(300000)
});
if (!result.ok || !(await result.json()).ok) throw new Error('Invite retry failed, HTTP '+result.status);
console.log('Invite retry completed.');
