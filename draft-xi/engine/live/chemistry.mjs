// Live-engine coordination. Familiarity is derived once from the existing
// squad, not from ratings or new player data. Never modifies physical skills.
import { uygun } from '../../ui/ortak.mjs';
import { clamp } from './physics.mjs';

const same = (a, b) => Boolean(a && b && a === b);
export function pairLink(a, b) {
  const af = a.former || [], bf = b.former || [];
  const former = af.some(c => c && bf.includes(c)) ||
    (b.club && af.includes(b.club)) || (a.club && bf.includes(a.club));
  return (3 * Number(same(a.nation, b.nation)) + 3 * Number(same(a.club, b.club)) +
    2 * Number(same(a.league, b.league)) + 2 * Number(Boolean(former))) / 10;
}

// NeonXI position values describe familiarity, not footballing ability.
// Use the supplied score for tactical adaptation only; do not modify skill
// ratings or draft eligibility. Preserve the previous behaviour when the
// source does not contain a position value (including keepers/fallbacks).
export function roleFit(player, role) {
  const score = player.positionRatings?.[role];
  if (Number.isInteger(score) && score >= 1 && score <= 99) {
    // The existing forced-role penalty is the floor; a position score of 99
    // is full familiarity, and eligible adjacent positions can still differ.
    return clamp(score / 99, 0.45, 1);
  }
  return player.positions?.includes(role) ? 1 : player.positions?.length && uygun(player, role) ? 0.85 : 0.45;
}

export function installCoordination(w, squads) {
  for (const [s, squad] of squads.entries()) {
    const team = w.teams[s];
    for (const p of team) {
      const player = squad.players[p.slot];
      p.fit = roleFit(player, p.role);
      p.links = Object.fromEntries(team.filter(q => q !== p).map(q =>
        [q.id, pairLink(player, squad.players[q.slot])]));
    }
  }
}
export const fit = p => p?.fit ?? 1;
export const familiar = (p, q) => p?.links?.[typeof q === 'number' ? q : q?.id] ?? 0;

// Only a recently seen moving teammate, under pressure, benefits from
// a familiar passing rhythm. Quality/accuracy and the lane itself remain real.
export function passAdaptation(p, a) {
  if (a.kind !== 'pass' || a.cross) return 0;
  const teamwork = familiar(p, a.to) * clamp((a.pressure - 0.25) / 0.6, 0, 1) *
    clamp(1 - (a.seenAgo ?? 1) / 0.4, 0, 1) * clamp((a.receiverSpeed ?? 0) / 3, 0, 1);
  return Math.round(8 * (1 - fit(p)) - 4 * teamwork);
}

export function runDelay(p, pivot, job) {
  return Math.max(0, (job === 'thirdMan' ? 12 : 0) +
    Math.round(10 * (1 - fit(p)) - 7 * familiar(p, pivot)));
}
