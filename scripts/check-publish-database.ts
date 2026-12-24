import { checkPublishDatabase } from '../lib/production-schema';
import { checkPlan } from './migration-plan.cjs';
checkPlan();
checkPublishDatabase().then(()=>console.log('Verified main database compatible; no migrations executed')).catch(error=>{
  // Connection errors may contain credentials; expose only our own compatibility diagnostics.
  console.error(error instanceof Error && /^(Database incompatible:|Explicit verified main)/.test(error.message) ? error.message : 'Target database verification failed; publish blocked');
  process.exitCode=1;
});
