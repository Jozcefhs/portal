import { batchCommitLiteralDocuments, branchPageSize, getDocument, listCollection, listCollectionPage, listRootCollectionIds } from './firestore.js';
import { canonicalSchoolBranchId, invalidateSchoolStructureCache, normalizeSchoolStructure } from './school-scope.js';
import { configuredStaffBranches } from './staff-branch-context.js';
import { desktopBranchRows } from './branch-school-presentation.js';
import { retiredBranches } from './branch-retirements.js';
import { regionalDirectoryChanges } from './regional-management.js';

const reject = (message,status=400) => { throw Object.assign(new Error(message),{status}); };
const label = value => String(value || '').trim().toLowerCase();
const referenceFields = [
  'BranchId','BranchIds','BranchName','Branch','Branches','ScopeKey','BranchScope','AssignedBranchId',
  'AssignedBranchIds','RegionalOriginalBranches','DeviceBranchId','UserBranchId','UserAssignedBranchIds',
  'EffectiveBranchId','HomeBranchId','WorkingBranchId','ActiveBranchId','DiscoveryBranchId',
  ...['Source','Destination','From','To','Target'].flatMap(k=>[k+'Branch',k+'BranchId'])
].flatMap(k=>[k,k[0].toLowerCase()+k.slice(1)]);
const verifyFailed = () => reject('Could not verify that every selected branch is empty. No changes were made. Retry or use Archive to keep its history.',409);

// Only project ownership fields. showMissing includes the document IDs of branches
// that have subcollections (e.g. attendance, church or school sections) but no parent document.
export async function branchesInUse(env, targets, roots=listRootCollectionIds, page=listCollectionPage) {
  const used = new Set(), references = new Map();
  for (const {id,name} of targets) for (const value of [id,label(name)]) {
    if (!references.has(value)) references.set(value,new Set());
    references.get(value).add(id);
  }
  function check(value) {
    if (Array.isArray(value)) return value.forEach(check);
    if (value && typeof value==='object') {
      for (const [k,v] of Object.entries(value)) { check(k); check(v); }
      return;
    }
    const text=label(value);
    for (const key of [text,...text.split(/--|__|[/:|]/)]) {
      for (const id of references.get(key) || []) used.add(id);
    }
  }
  const collections=await roots(env,{pageSize:1000});
  if (!collections.includes('settings')) verifyFailed();
  const queue=[...new Set(['schoolBranches','organisationBranches',...collections])]
    .filter(c=>!['branchRetirements','regionalBranches'].includes(c));
  // Hold one read snapshot across page boundaries. The confirmation runs
  // its own check, independent of the preview. A partial scan never authorises deletion.
  const query=new URLSearchParams({showMissing:'true',readTime:new Date().toISOString()}).toString();
  let budget=320;
  async function worker() {
    while(queue.length && used.size<targets.length) {
      const collection=queue.shift();
      let pageToken='';
      do {
        if (--budget<0) verifyFailed();
        const result=await page(env,encodeURIComponent(collection),{
          query,pageToken,pageSize:1000,select:referenceFields
        });
        if(!Array.isArray(result?.documents)) verifyFailed();
        for(const row of result.documents) {
          if(!row.__id) verifyFailed();
          if(collection==='settings' && (row.__id==='schoolStructure' || /^branch-directory-\d+$/.test(row.__id))) continue;
          if(/branch/i.test(collection) || collection==='settings') check(row.__id);
          for (const field of referenceFields) if(row[field]!=null) check(row[field]);
        }
        pageToken=result.nextPageToken;
      } while(pageToken && used.size<targets.length);
    }
  }
  await Promise.all(Array.from({length:4},worker));
  return used;
}

const db={get:getDocument,list:listCollection,used:branchesInUse,commit:batchCommitLiteralDocuments};

function ownerOnly(user) {
  if (!['school','faith','organization'].includes(user.edition) || user.role!=='Super Admin'
      || (user.assignedRole || user.role)!=='Super Admin' || user.branchAccess!=='all'
      || user.canSwitchBranches!==true || user.assignedBranchId || user.assignedBranchIds?.length
      || !user.subscriptionActive || user.subscriptionReadOnly || !user.username) {
    reject('An organisation-wide Super Admin with write access is required.',403);
  }
}

function directory(branches, retired) {
  return {
    branches:configuredStaffBranches({Branches:branches}),
    archived:retired.filter(row=>row.State==='archived').map(row=>({
      id:row.__id,name:row.Name,by:row.UpdatedBy,at:row.UpdatedAt
    }))
  };
}

export async function branchLifecycle(env,user,input,io=db) {
  ownerOnly(user);
  const {action,ids,preview}=input;
  if (!['directory','archive','restore','delete'].includes(action)) reject('Choose a branch action.');
  const root=await io.get(env,'settings','schoolStructure');
  const structure=normalizeSchoolStructure({...root,ActiveBranchId:''});
  const active=canonicalSchoolBranchId(root?.ActiveBranchId || structure.ActiveBranchId);
  const current=structure.Branches;
  const byId=new Map(current.map((b,i)=>[b.Id,{...b,raw:root?.Branches?.[i]}]));
  const retired=await retiredBranches(env,root,io.list);
  const inactive=new Map(retired.map(r=>[r.__id,r]));
  if(!byId.has(active) || (root?.Branches?.length && root.Branches.length!==byId.size)
      || retired.some(r=>byId.has(r.__id))) reject('Check the saved branch directory for conflicting IDs.',409);
  const protectedIds=new Set(['main',active,...[user.branchId,user.activeBranchId].filter(Boolean).map(id=>canonicalSchoolBranchId(id))]);
  for(const b of current) if (label(b.Name)==='main branch') protectedIds.add(b.Id);
  if(action==='directory') return {...directory(current,retired),protectedIds:[...protectedIds]};
  if(!root?.__updateTime || !root.Branches?.length) reject('Save the main branch before changing the directory.',409);
  if(!Array.isArray(ids) || ids.length<1 || ids.length>20 || ids.some(id=>typeof id!=='string' || !id || canonicalSchoolBranchId(id,'')!==id)
      || new Set(ids).size!==ids.length || typeof preview!=='boolean') reject('Choose 1 to 20 distinct branches and review the action.');
  const restoring=action==='restore';
  const version=JSON.stringify([root.__updateTime,user.username,action,ids]);
  if(!preview && (input.version!==version || input.confirmation!==action.toUpperCase())) {
    reject('Reload the directory and confirm the reviewed selection again.',409);
  }
  const items=ids.map(id=>{
    const record=restoring ? inactive.get(id) : byId.get(id);
    const issue=!record || (restoring && record.State!=='archived') ? 'This branch is no longer available.'
      : protectedIds.has(id) ? 'The main, default and current working branches are protected.' : '';
    return {id,name:record?.Name || id,issue};
  });
  const valid=items.filter(item=>!item.issue);
  if(action==='delete' && valid.length) {
    let used;
    try { used=await io.used(env,valid); } catch { verifyFailed(); }
    for(const item of valid) if(used.has(item.id)) item.issue='Records, assignments or activity exist. Use Archive instead.';
  }
  if(items.some(item=>item.issue)) {
    if(preview) return {version,items};
    reject('The selection is no longer eligible. Review it again. No branches were changed.',409);
  }

  const stamp={UpdatedAt:new Date().toISOString(),UpdatedBy:user.username};
  const writes=[];
  const wire=desktopBranchRows(current);
  const branches=restoring ? [...root.Branches] : root.Branches.filter((_,i)=>!ids.includes(current[i].Id));
  if(!branches.length) reject('At least one active branch is required.',409);
  for(const {id,name} of items) {
    const entry={collectionPath:'branchRetirements',documentId:id};
    if(restoring) {
      const saved=inactive.get(id);
      branches.push(saved.Branch);
      inactive.delete(id);
      writes.push({...entry,operation:'delete',updateTime:saved.__updateTime});
    } else {
      // Deleting removes the directory entry permanently. Keep a reservation
      // so an offline profile or repeated import cannot reuse that identity.
      const data={Name:name,DesktopName:wire.find(b=>b.Id===id).Name,...stamp,
        ...(action==='archive'?{State:'archived',Branch:byId.get(id).raw}:{State:'deleted'})};
      inactive.set(id,{__id:id,...data});
      writes.push({...entry,data,exists:false,restoreJsonTypes:true});
    }
  }
  const next=normalizeSchoolStructure({Branches:branches,ActiveBranchId:''}).Branches;
  if(next.length!==branches.length || !next.some(b=>b.Id===active) || (restoring && ids.some(id=>!next.some(b=>b.Id===id)))) {
    reject('Check the archived branch IDs before restoring.',409);
  }
  const regional=await regionalDirectoryChanges(env,user,root,branches,ids,stamp,io);
  if(preview) return {version,items,effects:regional.effects};
  const data={Branches:branches,InactiveBranchIds:[...inactive.keys()],...stamp};
  // Clearing the old pointer is necessary when the directory shrinks to one page.
  const updateMask=[...Object.keys(data),'BranchPages'];
  writes.unshift({collectionPath:'settings',documentId:'schoolStructure',data,updateMask,updateTime:root.__updateTime,restoreJsonTypes:true});
  // Remove only superseded directory pages, never branch-owned records.
  const remainingPages=Math.ceil(branches.length/branchPageSize)-1;
  for(let i=remainingPages;i<(root.BranchPages?.Count || 0);i++) {
    writes.push({collectionPath:'settings',documentId:'branch-directory-'+i,operation:'delete'});
  }
  writes.push(...regional.writes,{collectionPath:'staffSecurityAudit',documentId:'BRANCH-'+crypto.randomUUID(),exists:false,
    data:{Timestamp:stamp.UpdatedAt,Username:user.username,Action:action.toUpperCase()+' BRANCHES',
      Details:JSON.stringify({items,effects:regional.effects}),BranchId:'all',SourcePlatform:'Web'}});
  try { await io.commit(env,writes); }
  catch(error) {
    if(error.code==='FIRESTORE_WRITE_CONFLICT') reject('The directory changed. Reload and review the branches again.',409);
    throw error;
  }
  invalidateSchoolStructureCache();
  return {...directory(next,[...inactive.values()]),protectedIds:[...protectedIds],changed:items.length};
}
