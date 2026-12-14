import {recoverSchoolSetup} from '../../functions/lib/school-setup-recovery.js';

import {hashStaffPassword} from '../../functions/lib/staff-auth.js';


const origin='https://school.example';
const setupKey='schoolSetupCredentials/school-demo';
const loginPassword='fixture staff password';
const nextPassword='replacement setup secret';
const initialStaff=await hashStaffPassword(loginPassword);
const initialSetup=await hashStaffPassword('original school password');
export function fixture() {
  const env={DYNAMAX_WORKSPACE_ID:'school-demo',ORGANISATION_EDITION:'school',STAFF_SESSION_SECRET:'fixture-secret'};
  const actor={role:'Super Admin',username:'owner',branchAccess:'all',schoolSectionAccess:'All'};
  const staff={__id:'owner',Username:'owner',Role:'Super Admin',BranchAccess:'all',SchoolSectionAccess:'All',
    Active:true,RecoveryEmail:'owner@example.test',...initialStaff};
  const request=new Request(origin+'/api/school-setup-recovery',{method:'POST',headers:{Origin:origin}});
  const docs=new Map([[setupKey,{...initialSetup,CreatedBy:'original',__updateTime:'v0'}]]);
  const emails=[],cleared=[];
  let v=0;
  const db={
    requireStaffSession:async()=>structuredClone(actor),
    findStaffUserRecord:async()=>structuredClone(staff),
    getDocument:async(_,path,id)=>structuredClone(docs.get(path+'/'+id)),
    batchCommitLiteralDocuments:async(_,writes)=>{
      for (const w of writes) {
        const row=docs.get(w.collectionPath+'/'+w.documentId);
        if ((w.exists===false && row) || (w.updateTime && row?.__updateTime!==w.updateTime)) {
          throw Object.assign(new Error('Record changed'),{status:412});
        }
      }
      for (const w of writes) {
        const key=w.collectionPath+'/'+w.documentId;
        docs.set(key,{...(w.updateMask?docs.get(key):{}),...structuredClone(w.data),__updateTime:'v'+(++v)});
      }
    },
    deliverPasswordRecovery:async(_,path,id,message)=>emails.push(message),
    clearStaffLoginFailures:async(_,id)=>cleared.push(id)
  };
  const send=()=>recoverSchoolSetup(env,request,{action:'request',email:'ignored@example.test'},db);
  const code=()=>emails.at(-1).textContent.match(/\b\d{6}\b/)[0];
  const reset=(pin=code(),newPassword=nextPassword)=>recoverSchoolSetup(env,request,{action:'reset',code:pin,newPassword},db);
  const row=path=>[...docs.entries()].find(([key])=>key.startsWith(path+'/'))?.[1];
  return {env,actor,staff,docs,request,send,reset,code,emails,cleared,row,db};
}

export {origin,setupKey,loginPassword,nextPassword,initialSetup};
