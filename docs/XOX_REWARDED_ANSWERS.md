# XOX rewarded answer review

The existing post-match review becomes an optional rewarded placement when the provider is enabled. One successful ad unlocks all remaining answers for that match, and closing/reopening the review does not require another ad. No ad during gameplay; no unlock on dismissal, no-fill, error or cancellation. New match needs its own reward. Ordinary match results, points and replay remain independent.

**Release switch:** `side-games/rewarded-ads-v1.js` MODE is off. Until the publisher has approved H5 Games Ads access, verified consent handling, tested real provider callbacks and separated web from Android TWA traffic (or added native AdMob support), existing free answer review remains available. No new ad tag loads with MODE off. Localhost test mode may be enabled in a local checkout; never publish test mode to players. TWA detection is only a defensive heuristic, not a verified separation. Android AdMob SDK and rewarded ad unit still need integration. No Firebase or AAB changes in this PR.

Provider references: https://developers.google.com/ad-placement/docs/signup and https://developers.google.com/ad-placement/apis/adbreak

The answers are already computed from the downloadable player pool, so this is a UI reward gate, not a server-enforced entitlement.

## Higher or Lower continuation
The shared provider also supports `hl_continue`. When enabled, each wrong answer offers an optional rewarded continuation, without a fixed revive limit. A full view keeps the streak, question, used-player set and game identity; a fresh pair is shown, with no point added for the wrong answer. A preview pair is selected without changing the used set; if no new pair is available or the pool has ended, no ad is offered. Each loss records the attained score via the existing max-only leaderboard submission; game count increments once per run, including revives. Ad-assisted scores currently use the existing leaderboard (not a separate category). Cancellation, no-fill and dismissal do not resume. Production remains off for both games; no ad requests, no Firebase rule changes, no Android integration in this PR.
