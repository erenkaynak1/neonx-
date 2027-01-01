# Usage: python3 scripts/build_logo_svg.py assets/ui/logo-neon-xi.svg
#        python3 scripts/build_logo_svg.py assets/ui/logo-neon-xi-mask.svg --mask
"""Generate both SVGs from the approved NEON XI outline (512 x 113 reference)."""
import sys

# Keep the edges of the lightning tip separate so the shine follows the X.
d = (
    "M90 175V51H114L184 123V51H216V175H192L124 103V175Z"
    "M239 51H341V79H270V99H336V126H270V148H341V175H239Z"
    "M490 113A67.5 66 0 1 1 355 113A67.5 66 0 1 1 490 113Z"
    "M459 113A36.5 36 0 1 1 386 113A36.5 36 0 1 1 459 113Z"
    "M508 175V51H532L601 123V51H633V175H609L541 103V175Z"
    "M683 40H742L788 88L835 40H888L810 110L924 221L858 180"
    "L834 180L788 132L742 182H684L760 110Z"
    "M918 41H958V180H918Z"
)

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 225" role="img" aria-label="NEON XI">
<title>NEON XI</title>
<defs>
  <filter id="halo" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="bloom" x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="2.5"/></filter>
  <linearGradient id="tube" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#7dff2e"/><stop offset=".55" stop-color="#9dff1f"/><stop offset="1" stop-color="#5dff3c"/>
  </linearGradient>
  <path id="g" d="{d}" fill-rule="evenodd"/>
</defs>
<use href="#g" fill="none" stroke="#58ff1f" stroke-width="16" stroke-linejoin="miter" stroke-miterlimit="5" opacity=".46" filter="url(#halo)"/>
<use href="#g" fill="none" stroke="url(#tube)" stroke-width="7.5" stroke-linejoin="miter" stroke-miterlimit="5" filter="url(#bloom)" opacity=".9"/>
<use href="#g" fill="none" stroke="url(#tube)" stroke-width="4.8" stroke-linejoin="miter" stroke-miterlimit="5"/>
<use href="#g" fill="none" stroke="#faffda" stroke-width="2.3" stroke-linejoin="miter" stroke-miterlimit="5"/>
</svg>
'''
# --mask: white tube lines only (no halo, no body fill) for CSS mask-image shine sweeps.
mask_svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 225">
<path d="{d}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="miter" stroke-miterlimit="5"/>
</svg>
'''
open(sys.argv[1], "w").write(mask_svg if "--mask" in sys.argv[2:] else svg)
print("bytes", len(svg))
