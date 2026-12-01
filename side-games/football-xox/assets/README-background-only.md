# Futbol XOX artwork rule

Updated 2026-12-01: the side games move from drawn (SVG/CSS) visuals to AI-rendered raster art, at the owner's request.

- Raster artwork on the gameplay screen: the background (`xox-saha-v1.webp`; `xox-stadium-approved-v3.webp` stays for the
  shared skin) and the X / O marks as lit tokens (`xox-x-v1.webp`, `xox-o-v1.webp`, light on a transparent background).
- What stays live HTML/CSS: the hero/title, score/turn bar, row and column conditions, flags/nationality data, the 3×3
  cells, player names, status and controls.
- The X and O letters stay in the DOM as live text (screen readers, game state, the claim animation); the token is the
  element's background and the letter is made transparent (`xox-sahne-v1.css`). Tokens are 160 px, enough for the
  largest mark (about 48 CSS px) on a 3× screen.
