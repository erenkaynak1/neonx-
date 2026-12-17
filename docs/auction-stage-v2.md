# Açık Artırma — Stage v2
Approved dark, restrained design: text-only item and topic, muted green and warm gold player columns, five selection slots per side, neutral lime bidding timer, permanent original SVG gavel and separate block. Shared navigation unchanged. New gavel animation plays on a paid sale event only (not gifts or bids); 540 ms, head contacts the block at 335 ms, wood-like synthesized sound through NXFX, then existing SOLD stamp and card transfer. Reduced motion respects existing settings. Both host and guest replay the same sale events; rules, timers per turn, price, judge, and network protocol unchanged. Actual browser rendering and device audio must be verified; assets are original vector illustrations, not the exact generated mockup raster.

## Reference center revision
Only the auction board interior changes: reference-style player columns, text-only lot card with subtle diagonal corners and generic laurel ornament, open countdown arc, raster wooden/gold gavel on a separate illustrated base and understated table lighting. Existing header, offer controls and bottom navigation markup/rules are preserved. The original in-repo transparent gavel art is reused (not a flattened screenshot); rotation remains independent and the sound is synchronized with the paid-sale strike. The base and gavel artwork are an approximation of the supplied concept, not an exact crop. Browser visual validation remains required.


## Preview layer integration
The accepted browser preview is the source for the board proportions and both separate transparent WebP layers. These are copied byte-for-byte from the preview's embedded assets; no replacement gavel illustration. Header and bid bar markup unchanged, no shared navigation changes. Existing rules, online transport and paid-sale sound hook retained. Preview standalone rendering was checked previously; integrated live rendering has not been checked. This revision is prepared for review rather than auto-merged.


## Turn and text readability
Canonical player 0 turquoise / player 1 orange, shared across host and guest. Turn bar, active badge, arrows, buttons and countdown use current turn; last bid number and name use bidder color. Urgency red; lime retained for brand. Text fits with bounded binary search using untransformed client/scroll dimensions, font-ready and ResizeObserver refresh, whole-word wrapping first. No rule, networking, judge, menu or gavel changes. Verification is tracked in the dedicated auction visual workflow.
