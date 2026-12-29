import test from 'node:test';
import assert from 'node:assert/strict';
import { createAttempt, recordIntent, recordVerification, reconcileAttempt, finishAttempt, finishRollback } from './release-attempt.mjs';
const a='a'.repeat(40),b='b'.repeat(40),c='c'.repeat(40);
const before={api:{sha:a,revision:'api-old'},frontend:{sha:b,version:'1.0.0'}};
const api={sha:c,revision:'api-new'},frontend={sha:c,version:'1.1.0'};
const create=(deploy=['api','frontend'])=>createAttempt({id:'run-100-1',candidate:c,deploy,before});
test('record is created before mutation; selected API must verify before frontend can start',()=>{
 const attempt=create();
 assert.throws(()=>recordIntent(attempt,'frontend'));
 const started=recordIntent(attempt,'api');
 assert.equal(started.steps.api.status,'started');
 assert.throws(()=>recordIntent(started,'frontend'));
 assert.throws(()=>recordVerification(started,'api',{sha:b,revision:'wrong'}));
 const verified=recordVerification(started,'api',api);
 assert.equal(recordIntent(verified,'frontend').steps.frontend.status,'started');
 assert.equal(attempt.steps.api.status,'pending');
});
test('unknown or mismatched live revisions and incomplete attempts never authorize new candidate',()=>{
 const started=recordIntent(create(),'api');
 assert.equal(reconcileAttempt(started,before).status,'blocked');
 assert.equal(reconcileAttempt(started,{...before,api}).status,'blocked');
 assert.equal(reconcileAttempt(create(),{...before,api}).status,'blocked');
 assert.equal(reconcileAttempt(create(),{...before,api:null}).status,'blocked');
});
test('complete exact identity incl published frontend release is required',()=>{
 let a1=recordVerification(recordIntent(create(),'api'),'api',api);
 a1=recordVerification(recordIntent(a1,'frontend'),'frontend',frontend);
 assert.throws(()=>finishAttempt(a1,{...before,api,frontend},{published:false}));
 const completed=finishAttempt(a1,{api,frontend},{published:true});
 assert.equal(reconcileAttempt(completed,{api,frontend}).status,'settled');
 assert.equal(reconcileAttempt(completed,{api,frontend:{...frontend,version:'9.9.9'}}).status,'blocked');
});
test('API-only attempt does not advance frontend identity or require frontend release',()=>{
 const started=recordIntent(create(['api']),'api');
 const verified=recordVerification(started,'api',api);
 const completed=finishAttempt(verified,{api,frontend:before.frontend},{published:false});
 assert.equal(reconcileAttempt(completed,{api,frontend:before.frontend}).status,'settled');
 assert.throws(()=>finishAttempt(verified,{api,frontend},{published:false}));
});
test('a rollback requires explicit recovery evidence and exact previous identities',()=>{
 const attempt=recordIntent(create(),'api');
 assert.throws(()=>finishRollback(attempt,before,{rollbackVerified:true}));
 assert.throws(()=>finishRollback(attempt,{...before,api},{rollbackVerified:true,published:false}));
 const rolledBack=finishRollback(attempt,before,{rollbackVerified:true,published:false});
 assert.equal(reconcileAttempt(rolledBack,before).status,'rolled-back');
 assert.equal(reconcileAttempt(rolledBack,{...before,api}).status,'blocked');
 assert.throws(()=>recordIntent(rolledBack,'frontend'));
 assert.equal(reconcileAttempt(attempt,before).status,'blocked');
});
test('unknown, empty and out-of-order plans reject',()=>{
 for(const deploy of [[],['nope'],['frontend','api'],['api','api']]) assert.throws(()=>create(deploy));
});
