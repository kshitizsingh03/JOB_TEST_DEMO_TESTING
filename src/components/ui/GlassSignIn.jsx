import React,{useState} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {ArrowRight,ArrowLeft,Eye,EyeOff,Mail,Lock,User} from 'lucide-react';
import './glass-sign-in.css';

// Job Ready sign in. Design adapted from @jahed's sign-up (21st.dev); auth calls are unchanged.
export default function GlassSignIn({submit,allowRegistration,signup,toggle,alert,login,busy,lock,fail,root}){
  const [step,go]=useState(0),[visible,show]=useState(false);
  const [f,set]=useState({name:'',email:'',password:'',confirm:''});
  const steps=signup?['email','name','password','confirm']:['email','password'];
  const key=steps[step],last=step===steps.length-1,secret=key==='password'||key==='confirm';
  const title={email:signup?'Create account':'Welcome back',name:'Your name',password:signup?'Create password':'Enter password',confirm:'One last step'}[key];
  const Icon={email:Mail,name:User,password:Lock,confirm:Lock}[key];
  async function next(e){
    e.preventDefault();
    if(busy)return;
    if(!last){fail('');return go(step+1)}
    if(signup&&f.password!==f.confirm)return fail('Passwords do not match.');
    lock(true);fail('');
    try{await submit({name:f.name,email:f.email,password:f.password},signup)}catch(ex){fail(ex.message)}finally{lock(false)}
  }
  const swap={initial:{opacity:0,y:14,filter:'blur(6px)'},animate:{opacity:1,y:0,filter:'blur(0px)'},exit:{opacity:0,y:-14,filter:'blur(6px)'},transition:{duration:.25}};
  return <main className="gs">
    <div className="gs-bg" aria-hidden="true"><i/><i/><i/><i/></div>
    <strong className="gs-brand">SkillFlow / Job Ready</strong>
    <div className="gs-box">
      <AnimatePresence mode="wait">
        <motion.div key={title} {...swap}><h1>{title}</h1><p>{step?f.email:'Continue to your placement dashboard.'}</p></motion.div>
      </AnimatePresence>
      {alert&&<p role="alert">{alert}</p>}
      {!step&&<><a className="gs-glass" href={login}>Continue with Google</a>{submit&&<div className="gs-or">OR</div>}</>}
      {submit&&<form onSubmit={next}>
        <AnimatePresence mode="wait">
          <motion.label key={key} className="gs-glass gs-field" {...swap}>
            <Icon/>
            <input autoFocus={step>0} required name={key} aria-label={key==='confirm'?'Confirm password':key} placeholder={key==='confirm'?'Confirm password':key[0].toUpperCase()+key.slice(1)}
              type={secret?(visible?'text':'password'):key==='email'?'email':'text'} minLength={signup&&secret?6:undefined}
              autoComplete={secret?(signup?'new-password':'current-password'):key==='email'?'username':'name'}
              value={f[key]} onChange={e=>set({...f,[key]:e.target.value})}/>
            {secret&&<button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>show(!visible)}>{visible?<EyeOff/>:<Eye/>}</button>}
            <button className="gs-go" disabled={busy} aria-label={last?'Sign in':'Continue'}>{busy?'…':<ArrowRight/>}</button>
          </motion.label>
        </AnimatePresence>
        {step>0&&<button type="button" className="gs-link" onClick={()=>{go(step-1);fail('')}}><ArrowLeft/>Go back</button>}
      </form>}
      {allowRegistration&&<button className="gs-link" onClick={()=>{toggle(!signup);go(0);fail('')}}>{signup?'Already registered? Sign in':'Create a Job Ready account'}</button>}
      <nav><a href={root+'/admin/login'}>Admin login</a><a href="/saas">SaaS owner</a></nav>
    </div>
  </main>;
}
