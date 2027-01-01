import React from 'react';
import {Navigate} from 'react-router-dom';
import {base,campus} from '../../services/campus';
import {useApp} from '../../context/AppContext';
import {apiFetch} from '../../services/apiClient';
import PortalSignIn from '../../components/ui/PortalSignIn';

export default function AdminLoginPage(){
  const {authUser,loginAdminBackup}=useApp();
  if(['admin','super_admin'].includes(authUser?.role))return <Navigate replace to="/enter"/>;
  async function signIn(fields){
    if(campus==='main')await loginAdminBackup(fields);
    else await apiFetch('/api/admin/invite-login',{method:'POST',body:JSON.stringify(fields)});
    location.replace((base==='/'?'':base)+'/enter');
  }
  return <PortalSignIn portal="admin" submit={signIn}/>;
}
