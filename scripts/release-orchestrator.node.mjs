import test from 'node:test';
import assert from 'node:assert/strict';
import { executeRelease } from './release-orchestrator.mjs';
const a='a'.repeat(40), b='b'.repeat(40), c='c'.repeat(40);
const original={api:{sha:a,revision:'api-old'},frontend:{sha:b,version:'1.0.0'}};
const candidate={api:{sha:c,revision:'api-new'},frontend:{sha:c,version:'1.1.0'}};
const plan={id:'run-1',candidate:c,deploy:['api','frontend']};
function fixture({fail,deny=false}={}) {
 let ledger=null, live=structuredClone(original), published=false, locked=false;
 const events=[];
 const adapter={
  withLock:async fn=>{assert.equal(locked,false);locked=true;try{return await fn();}finally{locked=false;}},
  readLedger:async()=>structuredClone(ledger),readLive:async()=>structuredClone(live),
  authorize:async()=>{assert.ok(locked);if(deny)throw Error('denied');},
  save:async(prior,next)=>{assert.ok(locked);assert.deepEqual(prior,ledger);events.push('save:'+next.status+':'+Object.values(next.steps).map(s=>s.status).join(','));if(fail==='intent-save'&&next.steps.api?.status==='started')throw Error('save failed');ledger=structuredClone(next);},
  deploy:async(kind,sha)=>{assert.equal(ledger.steps[kind].status,'started');assert.equal(sha,c);events.push('deploy:'+kind);live[kind]=candidate[kind];if(fail===kind)throw Error('deploy failed');},
  verify:async kind=>structuredClone(live[kind]),
  publish:async()=>{assert.equal(ledger.steps.frontend.status,'verified');events.push('publish');published=true;if(fail==='publish')throw Error('publish uncertain');},
  readPublication:async()=>published
 };
 return {adapter,events,ledger:()=>ledger};
}
test('writes intent before deploying, verifies both before publication, retries are idempotent',async()=>{
 const f=fixture();const done=await executeRelease(plan,f.adapter);
 assert.equal(done.status,'complete');assert.deepEqual(f.events,['save:open:pending,pending','save:open:started,pending','deploy:api','save:open:verified,pending','save:open:verified,started','deploy:frontend','save:open:verified,verified','publish','save:complete:verified,verified']);
 assert.deepEqual(await executeRelease(plan,f.adapter),done);assert.equal(f.events.filter(x=>x==='publish').length,1);
});
test('failed intent write prevents effects and leaves attempt blocking',async()=>{
 const f=fixture({fail:'intent-save'});await assert.rejects(executeRelease(plan,f.adapter),/save failed/);assert.ok(!f.events.some(x=>x.startsWith('deploy')));await assert.rejects(executeRelease(plan,f.adapter),/Unresolved/);
});
test('partial deploy, uncertain publication and denied authorization never silently proceed',async()=>{
 for(const fail of ['api','frontend','publish']) {const f=fixture({fail});await assert.rejects(executeRelease(plan,f.adapter));assert.equal(f.ledger().status,'open');await assert.rejects(executeRelease({...plan,id:'run-2'},f.adapter),/Unresolved/);if(fail==='api')assert.ok(!f.events.includes('deploy:frontend'));}
 const f=fixture({deny:true});await assert.rejects(executeRelease(plan,f.adapter),/denied/);assert.deepEqual(f.events,[]);
});
test('API-only never publishes a frontend release',async()=>{const f=fixture();const result=await executeRelease({...plan,deploy:['api']},f.adapter);assert.equal(result.status,'complete');assert.ok(!f.events.includes('publish'));});
