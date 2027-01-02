import {query,queryOne,queryAll} from '../db.js';
import {ApiError} from '../lib/llm.js';

const clean=v=>String(v||'').trim().toLowerCase().replace(/:\d+$/,'').replace(/\.$/,'');
const own=host=>[process.env.BASE_URL,process.env.API_BASE_URL].some(u=>{try{return new URL(u).hostname===host}catch{return false}});

export async function clientByDomain(value){
  const host=clean(value);
  if(!host.includes('.')||/^[\d.]+$/.test(host)||own(host))return null;
  return queryOne('SELECT slug,domain,purchase FROM jr_control.clients WHERE domain=$1',[host]);
}
export async function setDomain(b){
  const slug=String(b.slug||''),domain=clean(b.domain);
  if(slug==='main'||!await queryOne('SELECT 1 FROM jr_control.clients WHERE slug=$1',[slug]))throw new ApiError(400,'Choose a client.');
  if(domain&&(!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)||own(domain)))throw new ApiError(400,'Enter a domain like learn.client.com.');
  if(domain&&await queryOne('SELECT 1 FROM jr_control.clients WHERE domain=$1 AND slug<>$2',[domain,slug]))throw new ApiError(409,'Domain already used by another client.');
  await query('UPDATE jr_control.clients SET domain=$2 WHERE slug=$1',[slug,domain||null]);
  return {ok:true};
}
export const domainList=()=>queryAll('SELECT slug,domain FROM jr_control.clients WHERE domain IS NOT NULL');
// Start page for a visitor who types only the client's domain.
export const homePath=c=>'/c/'+c.slug+(c.purchase?.services?.includes('Job Ready')?'/login':'/learn');
