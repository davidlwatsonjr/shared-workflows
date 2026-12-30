import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const workflow = readFileSync(new URL('../.github/workflows/priority-exceptions.yml', import.meta.url), 'utf8');
const run = workflow.split('        run: |\n')[1].split('\n').map(line => line.slice(10)).join('\n');
const mock = `#!/usr/bin/env node
const fs=require('node:fs');const f=process.env.FIXTURE;const d=JSON.parse(fs.readFileSync(f));const args=process.argv.slice(2);const path=args.find(a=>a.startsWith('repos/'));const method=args[args.indexOf('-X')+1];const emit=x=>console.log(typeof x==='string'?x:JSON.stringify(x));const save=()=>fs.writeFileSync(f,JSON.stringify(d));
if(d.fail){console.error('PRIVATE_RESPONSE');process.exit(1)}
const m=path.match(/issues\\/(\\d+)/);const i=m?d.issues[m[1]]:null;
if(path.includes('issue-field-values')){if(i.failFields)process.exit(1);emit(i.values??[])}
else if(path.includes('issues?'))emit(Object.entries(d.issues).filter(([n,x])=>path.includes('state=closed')?x.state==='closed'&&x.labels.some(l=>l.name==='needs-priority'):x.state==='open'&&!x.pull_request).map(([n])=>n).join('\\n'));
else if(path.endsWith('/labels?per_page=100'))emit([d.labelExists?[{name:'needs-priority'}]:[]]);
else if(!m&&path.endsWith('/labels')&&method==='POST'){d.labelExists=true;d.writes.push(['create']);emit({name:'needs-priority'})}
else if(m&&path.endsWith('/labels')&&method==='POST'){i.labels.push({name:'needs-priority'});d.writes.push(['add',Number(m[1])]);emit(i.labels)}
else if(m&&path.endsWith('/labels/needs-priority')&&method==='DELETE'){i.labels=i.labels.filter(l=>l.name!=='needs-priority');d.writes.push(['remove',Number(m[1])])}
else if(i)emit({...i,number:Number(m[1])});else process.exit(2);save();`;
const value=name=>[[{issue_field_name:'Priority',data_type:'single_select',single_select_option:{name}}]];
const issue=(category,state='open',values=[[]],flag=false)=>({state,status:category?{category}:null,labels:[{name:'unrelated'},...(flag?[{name:'needs-priority'}]:[])],values});
const fixture=()=>({labelExists:false,writes:[],issues:{1:issue('planned'),2:issue('started','open',value('P1'),true),3:issue('backlog'),4:issue('draft'),5:issue('completed','closed',[],true),6:issue('started','open',value('P3')),7:issue('started','open',[[]],true),8:issue(null),9:issue('started','open',[[{issue_field_name:'Project Priority',data_type:'single_select',single_select_option:{name:'P1'}}]])}});
function execute(data, env={}){const dir=mkdtempSync(join(tmpdir(),'priority-'));try{const path=join(dir,'fixture.json');writeFileSync(path,JSON.stringify(data));writeFileSync(join(dir,'gh'),mock,{mode:0o700});const r=spawnSync('bash',['-c',run],{encoding:'utf8',timeout:30000,env:{...process.env,PATH:dir+':'+process.env.PATH,FIXTURE:path,GH_TOKEN:'mock',REPOSITORY:'owner/repo',EVENT:'schedule',ACTION:'',ISSUE_NUMBER:'',AUDIT_ONLY:'false',...env}});assert.equal(r.error,undefined);return {...r,data:JSON.parse(readFileSync(path))}}finally{rmSync(dir,{recursive:true,force:true})}}
test('schedule flags only active missing Priority, removes stale labels and preserves all other data',()=>{const r=execute(fixture());assert.equal(r.status,0,r.stderr);assert.deepEqual(r.data.writes,[['create'],['add',1],['remove',2],['remove',5],['add',9]]);assert.deepEqual(r.data.issues[1].labels,[{name:'unrelated'},{name:'needs-priority'}]);const again=execute(r.data);assert.equal(again.status,0);assert.deepEqual(again.data.writes,r.data.writes)});
test('audit is read-only',()=>{const r=execute(fixture(),{AUDIT_ONLY:'true'});assert.equal(r.status,0,r.stderr);assert.deepEqual(r.data.writes,[]);assert.match(r.stdout,/3 missing/)});
test('status changes and field removals reconcile live state, not webhook payload',()=>{for(const action of ['opened','reopened','status_changed','field_removed']){const r=execute(fixture(),{EVENT:'issues',ACTION:action,ISSUE_NUMBER:'1'});assert.equal(r.status,0,r.stderr);assert.deepEqual(r.data.writes,[['create'],['add',1]])}});
test('restoring priority or leaving active status clears only exception label',()=>{for(const [action,n] of [['field_added','2'],['closed','5']]){const r=execute(fixture(),{EVENT:'issues',ACTION:action,ISSUE_NUMBER:n});assert.equal(r.status,0,r.stderr);assert.deepEqual(r.data.writes,[['remove',Number(n)]])}const d=fixture();d.issues[7].status={category:'backlog'};const r=execute(d,{EVENT:'issues',ACTION:'status_changed',ISSUE_NUMBER:'7'});assert.equal(r.status,0,r.stderr);assert.deepEqual(r.data.writes,[['remove',7]])});
test('API failures and malformed data fail closed; unrelated events do nothing',()=>{const d=fixture();d.issues[1].failFields=true;let r=execute(d,{EVENT:'issues',ACTION:'field_removed',ISSUE_NUMBER:'1'});assert.notEqual(r.status,0);assert.deepEqual(r.data.writes,[]);assert.doesNotMatch(r.stderr+r.stdout,/PRIVATE_RESPONSE/);delete d.issues[1].status;r=execute(d,{EVENT:'issues',ACTION:'status_changed',ISSUE_NUMBER:'1'});assert.notEqual(r.status,0);assert.deepEqual(r.data.writes,[]);r=execute(fixture(),{EVENT:'issues',ACTION:'labeled',ISSUE_NUMBER:'1'});assert.equal(r.status,0);assert.deepEqual(r.data.writes,[])});
