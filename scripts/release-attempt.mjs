// Pure production-attempt protocol. Persist every returned record durably before
// beginning the next side effect. The caller owns the production lock, trusted
// observations, authorization and storage; this module performs no writes.
const order=['api','frontend'];
const sha=/^[a-f0-9]{40}$/;
const version=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const revision=/^[a-z][a-z0-9-]{0,62}$/;
const need=(ok,message)=>{if(!ok)throw new Error(message);};
function validIdentity(kind,value){
 return value!==null&&typeof value==='object'&&typeof value.sha==='string'&&sha.test(value.sha)&&
  (kind==='api'?typeof value.revision==='string'&&revision.test(value.revision):
    typeof value.version==='string'&&version.test(value.version));
}
function same(kind,a,b){
 return validIdentity(kind,a)&&validIdentity(kind,b)&&a.sha===b.sha&&
  (kind==='api'?a.revision===b.revision:a.version===b.version);
}
function identitiesMatch(a,b){return order.every(k=>same(k,a?.[k],b?.[k]));}
function validatePlan({id,candidate,deploy,before}){
 need(typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id),'Invalid attempt ID');
 need(typeof candidate==='string'&&sha.test(candidate),'Invalid candidate');
 need(Array.isArray(deploy)&&deploy.length>0&&deploy.join(',')===order.filter(k=>deploy.includes(k)).join(','),'Invalid ordered component plan');
 need(order.every(k=>validIdentity(k,before?.[k])),'Missing exact prior component identity');
}
export function createAttempt(plan){
 validatePlan(plan);
 const {id,candidate,deploy,before}=structuredClone(plan);
 return {schema:1,id,candidate,deploy,before,status:'open',steps:Object.fromEntries(deploy.map(k=>[k,{status:'pending'}]))};
}
function validateRecord(a){
 validatePlan(a);
 need(a.schema===1&&['open','complete','rolled-back'].includes(a.status),'Invalid attempt record');
 let pendingSeen=false;
 for(const k of a.deploy){
  const step=a.steps?.[k];
  need(['pending','started','verified'].includes(step?.status),'Invalid step status');
  if(pendingSeen)need(step.status==='pending','Invalid step order');
  if(step.status!=='verified')pendingSeen=true;
  else need(validIdentity(k,step.identity)&&step.identity.sha===a.candidate,'Invalid verified identity');
 }
 if(a.status==='complete')need(!pendingSeen,'Incomplete terminal record');
}
function update(a,kind,step){
 const next=structuredClone(a);
 next.steps[kind]=step;
 return next;
}
export function recordIntent(a,kind){
 validateRecord(a);
 need(a.status==='open'&&a.deploy.find(k=>a.steps[k].status!=='verified')===kind&&a.steps[kind].status==='pending','Unsettled or out-of-order intent');
 return update(a,kind,{status:'started'});
}
export function recordVerification(a,kind,identity){
 validateRecord(a);
 need(a.status==='open'&&a.steps?.[kind]?.status==='started','No recorded deployment intent');
 need(validIdentity(kind,identity)&&identity.sha===a.candidate,'Live identity does not match exact candidate');
 return update(a,kind,{status:'verified',identity:structuredClone(identity)});
}
function expected(a){
 return Object.fromEntries(order.map(k=>[k,a.deploy.includes(k)?a.steps[k].identity:a.before[k]]));
}
export function verifyAttemptLive(a,live){
 validateRecord(a);
 need(a.status==='open'&&a.deploy.every(k=>a.steps[k].status==='verified'),'Attempt not fully verified');
 need(identitiesMatch(expected(a),live),'Live identity differs from verified components');
}
export function finishAttempt(a,live,{published}={}){
 verifyAttemptLive(a,live);
 need(!a.deploy.includes('frontend')||published===true,'Frontend release not published');
 return {...structuredClone(a),status:'complete'};
}
export function finishRollback(a,live,{rollbackVerified=false,published}={}){
 validateRecord(a);
 need(a.status==='open'&&rollbackVerified===true&&published===false,'Recovery is not independently verified or publication is unresolved');
 need(identitiesMatch(a.before,live),'Rollback did not restore previous component identities');
 return {...structuredClone(a),status:'rolled-back'};
}
export function reconcileAttempt(a,live){
 validateRecord(a);
 if(a.status==='complete')return {status:identitiesMatch(expected(a),live)?'settled':'blocked'};
 // Identical old live identity alone does not prove cancellation or rollback:
 // an in-flight job may still mutate production. Caller must independently
 // verify recovery, no outstanding writers and publication integrity.
 if(a.status==='rolled-back')return {status:identitiesMatch(a.before,live)?'rolled-back':'blocked'};
 return {status:'blocked'};
}
