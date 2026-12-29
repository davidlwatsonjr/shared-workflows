import { createAttempt, recordIntent, recordVerification, finishAttempt, verifyAttemptLive, reconcileAttempt } from './release-attempt.mjs';

// Wiring contract: adapter holds the same exclusive production lock used by every
// writer. save() must durably compare-and-set the exact prior ledger value. All
// observation/authorization methods must fail closed and throw on uncertainty.
// No cloud credentials or provider-specific side effects are implemented here.
export async function executeRelease(plan, adapter) {
 return adapter.withLock(async () => {
  const previous = await adapter.readLedger();
  const live = await adapter.readLive();
  if (previous !== null && reconcileAttempt(previous, live).status === 'blocked') {
   throw new Error('Unresolved production attempt');
  }
  if (previous?.id === plan.id) {
   if (previous.candidate !== plan.candidate || previous.deploy.join(',') !== plan.deploy.join(',')) throw new Error('Attempt ID reused with different plan');
   return previous;
  }
  // Must verify exact current main candidate, selected paths, required checks,
  // authorization, current mode and due time under the same lock.
  await adapter.authorize(plan, live);
  let current = createAttempt({ ...plan, before: live });
  await adapter.save(previous, current);
  const persist = async next => {
   await adapter.save(current, next);
   current = next;
  };
  for (const kind of current.deploy) {
   await persist(recordIntent(current, kind));
   await adapter.deploy(kind, current.candidate);
   const observed = await adapter.verify(kind, current.candidate);
   await persist(recordVerification(current, kind, observed));
  }
  // Recheck live before publication as well as afterwards. The frontend deploy
  // adapter may encapsulate its existing environment and smoke gates, but must
  // not publish before this explicit checkpoint.
  const liveBeforePublish = await adapter.readLive();
  verifyAttemptLive(current, liveBeforePublish);
  if (current.deploy.includes('frontend')) await adapter.publish(current);
  const publication = current.deploy.includes('frontend') ? await adapter.readPublication(current) : false;
  await persist(finishAttempt(current, await adapter.readLive(), {published:publication}));
  return current;
 });
}
