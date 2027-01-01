import React from 'react';
import {useNavigate} from 'react-router-dom';
import {campus} from '../services/campus';
import {useApp} from '../context/AppContext';
import PortalSignIn from '../components/ui/PortalSignIn';

export default function LoginPage(){
  const {loginWithPassword,registerWithPassword}=useApp();
  const navigate=useNavigate();
  async function submit(fields,signup){
    await (signup?registerWithPassword:loginWithPassword)(fields);
    navigate('/',{replace:true});
  }
  return <PortalSignIn portal="student" allowRegistration={campus==='main'} submit={campus==='main'?submit:null}/>;
}
