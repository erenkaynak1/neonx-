import { simulateMatch } from '../../engine/match.mjs?v=22';
import { buildState, highlights } from './durum.mjs?v=7';

// Only a local match may take new inputs from a viewer. Online, replay and
// bracket results are authoritative on the engine's shared physical timeline.
export function planner(input) {
  let worker;
  const contacts = new Map();
  return {
    contacts,
    dispose() { worker?.terminate(); worker = null; },
    request(k, contact, accept) {
      contacts.set(k,contact);
      const data = { ...input, contacts };
      const fallback = () => { this.dispose(); accept(simulateMatch(data)); };
      try {
        worker ??= new Worker(new URL('./replan-worker.mjs?v=1',import.meta.url), { type:'module' });
        worker.onmessage = ({data}) => accept(data);
        worker.onerror = fallback;
        worker.postMessage(data);
      } catch { fallback(); } // older WebViews without module workers
    }
  };
}

// Preserve already-played events, body identity, live formation changes and
// the score array referenced by the renderer. No replay of a cancelled goal.
export function replaceFuture(match, result, k, options) {
  const next = buildState(result);
  if (next.E[k]?.type !== 'intercept' || next.E[k+1]?.how !== 'intercept')
    throw new Error('Contact did not resolve at the requested event');
  const current = match.reel[match.hi];
  const rest = highlights(next, options).filter(h => h.b > k+1);
  current.b = k+1;
  // Keep the first counter action in the same camera shot.
  if (next.E[k+2] && !['half_time','full_time','added_time'].includes(next.E[k+2].type)) {
    current.b++;
    if (next.E[current.b].type === 'shot' && next.E[current.b+1]) current.b++;
  }
  if (rest[0]?.a <= current.b+1) current.b = Math.max(current.b,rest.shift().b);
  match.reel.splice(match.hi+1,Infinity,...rest);
  match.r = result;
  Object.assign(match.S,next,{lineup:match.W.lineup});
  return current.b;
}
