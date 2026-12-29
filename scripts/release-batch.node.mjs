import test from 'node:test';
import assert from 'node:assert/strict';
import { planBatch, changedPaths, planFromCheckout } from './release-batch.mjs';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const a='a'.repeat(40), b='b'.repeat(40), c='c'.repeat(40);
const minute=60_000, start=1_800_000_000_000;
const component=(base,paths)=>({base,verified:true,paths});
const sample=(over={})=>({
  candidate:c, mode:'batched', now:start+25*minute,
  firstPendingAt:start, lastPendingAt:start+20*minute,
  unresolved:false, emergency:false,
  components:{
    frontend:component(a,['src/App.tsx','release-notes/change.json']),
    api:component(b,['server/index.mjs'])
  },
  rules:{frontend:['src/','release-notes/'],api:['server/'],shared:['package.json'],ignored:['docs/','README.md','.github/']},
  ...over
});
test('quiet window resets and does not release early',()=>{
  const p=planBatch(sample());
  assert.equal(p.status,'waiting');assert.equal(p.dueAt,start+50*minute);
});
test('quiet boundary releases both components in one candidate',()=>{
  const p=planBatch(sample({now:start+50*minute}));
  assert.equal(p.status,'ready');assert.deepEqual(p.deploy,['api','frontend']);assert.equal(p.candidate,c);
});
test('continuous merges cannot reset maximum age',()=>{
  const p=planBatch(sample({now:start+120*minute,lastPendingAt:start+119*minute}));
  assert.equal(p.status,'ready');assert.equal(p.dueAt,start+120*minute);
});
test('immediate / emergency bypass timing but paused wins',()=>{
  assert.equal(planBatch(sample({mode:'immediate'})).status,'ready');
  assert.equal(planBatch(sample({emergency:true})).status,'ready');
  assert.equal(planBatch(sample({mode:'paused',emergency:true})).status,'paused');
});
test('unresolved deployment blocks even emergency and immediate modes',()=>{
  assert.equal(planBatch(sample({unresolved:true,emergency:true,mode:'immediate'})).status,'blocked');
});
test('independent component baselines catch earlier API changes',()=>{
  const p=planBatch(sample({mode:'immediate',components:{frontend:component(a,['docs/README.md']),api:component(b,['server/index.mjs'])}}));
  assert.deepEqual(p.deploy,['api']);
});
test('docs and workflow-only changes do not deploy; shared or unknown paths fail conservatively',()=>{
  const both=paths=>({frontend:component(a,paths),api:component(b,paths)});
  assert.equal(planBatch(sample({components:both(['docs/a.md','.github/workflows/ci.yml','README.md'])})).status,'noop');
  assert.deepEqual(planBatch(sample({mode:'immediate',components:both(['package.json'])})).deploy,['api','frontend']);
  assert.deepEqual(planBatch(sample({mode:'immediate',components:both(['new-runtime.conf'])})).deploy,['api','frontend']);
});
test('missing evidence, unknown modes and invalid clocks fail closed',()=>{
  assert.throws(()=>planBatch(sample({mode:'typo'})));
  assert.throws(()=>planBatch(sample({firstPendingAt:undefined})));
  assert.throws(()=>planBatch(sample({lastPendingAt:start+26*minute})));
  assert.throws(()=>planBatch(sample({components:{frontend:{base:a,verified:false,paths:[]},api:component(b,[])}})));
});
test('git comparison sees cumulative changes, deletions and both sides of rename and rejects divergence',()=>{
  const dir=mkdtempSync(join(tmpdir(),'release-batch-'));
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();
  try {
    git('init','-q');git('config','user.name','fixture');git('config','user.email','fixture@example.test');
    mkdirSync(join(dir,'server'));writeFileSync(join(dir,'server','old.mjs'),'old');
    git('add','.');git('commit','-qm','base');
    const base=git('rev-parse','HEAD');
    git('mv','server/old.mjs','server/new.mjs');git('commit','-qm','rename');
    writeFileSync(join(dir,'frontend.js'),'frontend');git('add','.');git('commit','-qm','frontend');
    const head=git('rev-parse','HEAD');
    assert.deepEqual(changedPaths(dir,base,head),['frontend.js','server/new.mjs','server/old.mjs']);
    assert.throws(()=>changedPaths(dir,head,base),/ancestor/);
    assert.throws(()=>changedPaths(dir,'not-a-sha',head));
    const state=sample({candidate:head,mode:'immediate',components:{
      frontend:component(base,[]),api:component(base,[])
    }});
    assert.deepEqual(planFromCheckout(state,dir).deploy,['api','frontend']);
    assert.throws(()=>planFromCheckout({...state,candidate:base},dir),/exact checkout/);
    assert.throws(()=>planFromCheckout({...state,components:{frontend:component(head,[]),api:component('d'.repeat(40),[])}},dir),/ancestor/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
