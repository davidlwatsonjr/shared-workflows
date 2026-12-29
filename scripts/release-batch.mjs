// Deterministic, read-only release planning. Caller owns trusted deployment
// evidence, push timestamps and the production lock; this module cannot deploy.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const sha=/^[a-f0-9]{40}$/;
const components=['api','frontend'];
const quiet=30*60_000, maximum=120*60_000;
function requireThat(ok,message) { if(!ok) throw new Error(message); }
function validPath(path) {
  return typeof path==='string' && path.length>0 && !path.startsWith('/') &&
    !path.split('/').some(p=>p==='..'||p==='.') && !/[\u0000-\u001f\u007f\\]/.test(path);
}
function matches(path, patterns) {
  return patterns.some(p=>p.endsWith('/')?path.startsWith(p):path===p);
}
function affected(path,rules) {
  // A declared runtime input takes precedence over an ignore rule.
  if(matches(path,rules.shared)) return components;
  const explicit=components.filter(c=>matches(path,rules[c]));
  if(explicit.length) return explicit;
  if(matches(path,rules.ignored)) return [];
  return components; // Unclassified changes are never silently skipped.
}
export function planBatch(state) {
  requireThat(state && sha.test(state.candidate),'Invalid candidate SHA');
  requireThat(['immediate','batched','paused'].includes(state.mode),'Invalid release mode');
  requireThat(typeof state.unresolved==='boolean' && typeof state.emergency==='boolean','Missing release state');
  const result=(status,deploy=[],dueAt=null)=>({status,candidate:state.candidate,deploy,dueAt});
  if(state.unresolved) return result('blocked');
  if(state.mode==='paused') return result('paused');
  for(const key of [...components,'shared','ignored']) {
    requireThat(Array.isArray(state.rules?.[key]) && state.rules[key].every(validPath),'Invalid component rules');
  }
  const deploy=components.filter(c=>{
    const evidence=state.components?.[c];
    requireThat(evidence?.verified===true && sha.test(evidence.base) && Array.isArray(evidence.paths) &&
      evidence.paths.every(validPath),'Missing verified component baseline: '+c);
    return evidence.paths.some(p=>affected(p,state.rules).includes(c));
  });
  if(!deploy.length) return result('noop');
  const {now,firstPendingAt,lastPendingAt}=state;
  requireThat([now,firstPendingAt,lastPendingAt].every(Number.isSafeInteger) &&
    firstPendingAt>0&&firstPendingAt<=lastPendingAt&&lastPendingAt<=now,'Invalid pending timestamps');
  const dueAt=Math.min(lastPendingAt+quiet,firstPendingAt+maximum);
  return result(state.emergency||state.mode==='immediate'||now>=dueAt?'ready':'waiting',deploy,dueAt);
}

export function changedPaths(cwd,base,candidate) {
  requireThat(sha.test(base)&&sha.test(candidate),'Invalid comparison SHA');
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  try {git('merge-base','--is-ancestor',base,candidate);}
  catch {throw new Error('Verified baseline is not an ancestor of candidate');}
  return git('diff','--no-renames','--name-only','-z',base,candidate,'--').split('\0').filter(Boolean);
}

export function planFromCheckout(state,cwd) {
  requireThat(state && sha.test(state.candidate),'Invalid candidate SHA');
  const head=execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
  requireThat(state.candidate===head,'Candidate must match the exact checkout');
  if(state.unresolved||state.mode==='paused') return planBatch(state);
  const evidence=Object.fromEntries(components.map(c=>{
    const e=state.components?.[c];
    requireThat(e?.verified===true&&sha.test(e.base),'Missing verified component baseline: '+c);
    return [c,{...e,paths:changedPaths(cwd,e.base,state.candidate)}];
  }));
  return planBatch({...state,components:evidence});
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const plan=planFromCheckout(JSON.parse(process.env.RELEASE_BATCH_STATE),process.cwd());
  const json=JSON.stringify(plan);
  console.log(json);
  if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,'plan='+json+'\n');
}
