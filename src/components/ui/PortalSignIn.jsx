import React,{lazy,Suspense,useState} from 'react';
import {ArrowRight,Eye,EyeOff,Sun,Moon} from 'lucide-react';
import {base,campus} from '../../services/campus';
import {apiUrl} from '../../services/apiUrl';
import './portal-sign-in.css';
import GlassSignIn from './GlassSignIn';

const Smoke=lazy(()=>import('./smoke-shader').then(m=>({default:m.ShaderBackground})));
const root=base==='/'?'':base;
export default function PortalSignIn({portal,submit,children,allowRegistration=false,issue,google}){
  const admin=portal==='admin',learn=portal==='learn';
  const name=admin?'Campus admin':learn?'LMS':'Job Ready';
  const [light,theme]=useState(false),[visible,show]=useState(false),[busy,lock]=useState(false);
  const [err,fail]=useState(''),[signup,toggle]=useState(allowRegistration&&new URLSearchParams(location.search).has('signup'));
  const alert=err||issue||new URLSearchParams(location.search).get('error');
  const login=google||apiUrl('/api/auth/google/start?'+new URLSearchParams({campus,portal}));
  async function send(e){
    e.preventDefault();
    if(busy)return;
    const data=Object.fromEntries(new FormData(e.currentTarget));
    lock(true);fail('');
    try{await submit(data,signup)}catch(ex){fail(ex.message)}finally{lock(false)}
  }
  if(portal==='student')return <GlassSignIn {...{submit,allowRegistration,signup,toggle,alert,login,busy,lock,fail,root}}/>;
  return <main className={'sf-entry'+(light?' sf-light':'')}>
    <section className="sf-art">
      <div aria-hidden="true" className="sf-cloud"><Suspense fallback={null}><Smoke/></Suspense></div>
      <strong>SkillFlow<span> / {name}</span></strong>
      <div><h2>{admin?'Bring your team together.':learn?'One lesson at a time.':'Make your next move.'}</h2>
        <p>{admin?'Manage your campus in one place.':learn?'Your courses, notes and practice sessions.':'Prepare, practise and find your next opportunity.'}</p></div>
    </section>
    <section className="sf-form">
      <button className="sf-theme" onClick={()=>theme(!light)}>{light?<Sun/>:<Moon/>}{light?'Light':'Dark'}</button>
      <div className="sf-inner">
        <strong>{name} / {admin?'Staff':'Student'}</strong>
        <h1>{signup?'Create account':'Welcome back'}</h1>
        <p>{admin?'Use your approved Google account or the password in your invitation.':learn?'Sign in with your enrolled email.':'Continue to your placement dashboard.'}</p>
        {alert&&<p role="alert">{alert}</p>}
        {children}
        {submit&&<form onSubmit={send}>
          {signup&&<label>Full name<input autoComplete="name" name="name" required/></label>}
          <label>Email<input name="email" type="email" placeholder="you@example.com" autoComplete="username" required/></label>
          <label>{admin&&campus!=='main'?'Temporary password':'Password'}
            <span className="sf-pass"><input name="password" type={visible?'text':'password'} required autoComplete={signup?'new-password':admin&&campus!=='main'?'one-time-code':'current-password'}/>
              <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>show(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></span>
          </label>
          <button className="go" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'} <ArrowRight/></button>
        </form>}
        {(submit||children)&&<div className="sf-divider">or</div>}
        <a className="sf-google" href={login}>Continue with Google</a>
        {allowRegistration&&<button className="sf-toggle" onClick={()=>{toggle(!signup);fail('')}}>{signup?'Already registered? Sign in':'Create a Job Ready account'}</button>}
        <nav>{admin?<><a href={root+'/login'}>Job Ready</a><a href={root+'/learn'}>LMS</a></>:<a href={root+'/admin/login'}>Admin login</a>}<a href="/saas">SaaS owner</a></nav>
      </div>
    </section>
  </main>
}
