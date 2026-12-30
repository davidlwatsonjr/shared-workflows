import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const workflow = readFileSync(new URL('../.github/workflows/project-membership.yml', import.meta.url), 'utf8');
const run = workflow.split('        run: |\n')[1].split('\n').map(line => line.slice(10)).join('\n');
assert.ok(run.includes('set -euo pipefail'));

const mock = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const f = process.env.FIXTURE;
const fixture = JSON.parse(fs.readFileSync(f, 'utf8'));
const param = name => args.find(a => a.startsWith(name + '='))?.slice(name.length + 1);
const emit = x => console.log(typeof x === 'string' ? x : JSON.stringify(x));
const finish = () => fs.writeFileSync(f, JSON.stringify(fixture));
const query = param('query') || '';
const issue = param('issue');
const item = param('item');
const project = param('project');
fixture.calls++;
if (fixture.fail) { finish(); console.error('PRIVATE_RESPONSE_DO_NOT_LOG'); process.exit(1); }
if (args.some(a => a.startsWith('repos/'))) emit(fixture.list.join('\\n'));
else if (query.includes('projectV2(number:')) emit('p' + param('number'));
else if (query.includes('field(name:"Status")')) emit({id:'field',options:[{name:'Todo',id:'todo'},{name:'In progress',id:'progress'}]});
else if (query.includes('items(first:')) emit(Object.entries(fixture.items).filter(([k,v]) => v.project === project).map(([k,v]) => v.issue + '\\t' + k).join('\\n'));
else if (query.includes('addProjectV2ItemById')) {
  const key = project + '-' + issue; fixture.writes.push(['add',project,issue]);
  fixture.items[key] = {project,issue,status:null}; emit(key);
} else if (query.includes('updateProjectV2ItemFieldValue')) {
  fixture.writes.push(['status',item,param('option')]);
  fixture.items[item].status = param('option') === 'todo' ? 'Todo' : 'In progress';
  if (fixture.badReadback) fixture.items[item].status = 'Backlog'; emit(item);
} else if (query.includes('node(id:$issue)')) {
  const v=fixture.issues[issue]; emit(v ? {id:issue,state:v.state,repository:{nameWithOwner:v.repo}} : null);
} else if (query.includes('node(id:$item)')) {
  const v=fixture.items[item], i=fixture.issues[v.issue];
  emit({content:{id:v.issue,state:i.state,repository:{nameWithOwner:i.repo},status:i.status ? {name:i.status}:null},fieldValueByName:v.status ? {name:v.status}:null});
} else { console.error('unexpected query'); process.exit(2); }
finish();
`;

const repo = 'owner/repo';
function fixture() {
  return {
    list:['missing','blank','mismatch','none','closed','transferred','unmatched','present'], calls:0, writes:[],
    issues:Object.fromEntries([
      ['missing','OPEN',repo,'Todo'],['blank','OPEN',repo,'In progress'],['mismatch','OPEN',repo,'Todo'],
      ['none','OPEN',repo,null],['closed','CLOSED',repo,'Done'],['transferred','OPEN','owner/other','Todo'],
      ['unmatched','OPEN',repo,'Custom'],['present','OPEN',repo,'Todo'],
    ].map(([id,state,repo,status])=>[id,{state,repo,status}])),
    items:{blank:{project:'p2',issue:'blank',status:null},mismatch:{project:'p2',issue:'mismatch',status:'In progress'},
      none:{project:'p2',issue:'none',status:null},unmatched:{project:'p2',issue:'unmatched',status:null},present:{project:'p2',issue:'present',status:'Todo'}}
  };
}
function execute(data, opts={}) {
  const dir=mkdtempSync(join(tmpdir(),'membership-'));
  try {
    const path=join(dir,'fixture.json'); writeFileSync(path, JSON.stringify(data));
    writeFileSync(join(dir,'gh'),mock,{mode:0o700});
    const result=spawnSync('bash',['-c',run],{encoding:'utf8',timeout:30000,env:{
      ...process.env,PATH:dir+':'+process.env.PATH,FIXTURE:path,GH_TOKEN:'mock-not-real',OWNER:'owner',REPOSITORY:repo,
      EVENT:'workflow_dispatch',ACTION:'',ISSUE_ID:'',AGGREGATE:'2',DEDICATED:'0',AUDIT_ONLY:'true',...opts
    }});
    assert.equal(result.error,undefined);
    return {...result, data:JSON.parse(readFileSync(path,'utf8'))};
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
test('audit is read-only; reports missing, blank and disagreements',()=>{
  const r=execute(fixture()); assert.equal(r.status,0,r.stderr); assert.deepEqual(r.data.writes,[]);
  assert.match(r.stdout,/1 missing, 0 added; 2 blank Status, 0 seeded, 1 mismatches, 1 unmatched options/);
});
test('repair adds only the live open issue and seeds only exact blank statuses',()=>{
  const r=execute(fixture(),{AUDIT_ONLY:'false',DEDICATED:'2'});
  assert.equal(r.status,0,r.stderr); assert.deepEqual(r.data.writes,[['add','p2','missing'],['status','p2-missing','todo'],['status','blank','progress']]);
  const second=execute(r.data,{AUDIT_ONLY:'false'}); assert.equal(second.status,0); assert.deepEqual(second.data.writes,r.data.writes);
});
test('unsupported event is ignored, reopened event is scoped to the issue',()=>{
  let r=execute(fixture(),{EVENT:'issues',ACTION:'closed',ISSUE_ID:'missing',AUDIT_ONLY:'false'});
  assert.equal(r.status,0); assert.equal(r.data.calls,0);
  r=execute(fixture(),{EVENT:'issues',ACTION:'reopened',ISSUE_ID:'missing',AUDIT_ONLY:'false'});
  assert.equal(r.status,0,r.stderr); assert.deepEqual(r.data.writes,[['add','p2','missing'],['status','p2-missing','todo']]);
});
test('API failures fail closed and do not print raw responses',()=>{
  const data=fixture(); data.fail=true;
  const r=execute(data,{AUDIT_ONLY:'false'}); assert.notEqual(r.status,0); assert.deepEqual(r.data.writes,[]);
  assert.doesNotMatch(r.stdout+r.stderr,/PRIVATE_RESPONSE_DO_NOT_LOG|mock-not-real/);
});
test('unexpected issue identity/state and status readback fail instead of silently passing',()=>{
  const data=fixture(); data.list=['not-found'];
  const r=execute(data,{AUDIT_ONLY:'false'}); assert.notEqual(r.status,0); assert.deepEqual(r.data.writes,[]);
  const bad=fixture(); bad.badReadback=true;
  const r2=execute(bad,{AUDIT_ONLY:'false'}); assert.notEqual(r2.status,0); assert.match(r2.stderr+r2.stdout,/readback differs/);
});
