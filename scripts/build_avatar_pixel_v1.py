"""NEON XI — cyberpunk HD pixel-art avatar pool (a01–a16).
Renders each portrait at 192x192 with lighting, quantizes to a limited palette and clips it to the
octagon neon frame. Output: assets/avatars/px/aNN.webp (lossless). a17 Admin / a18 Karaboğa are photos
and are not generated here.

Run: python3 scripts/build_avatar_pixel_v1.py
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

N = 192      # final pixel grid
U = 128 / N  # geometry units per pixel
S = 4        # supersampling
R = N * S
ys, xs = np.mgrid[0:R, 0:R]
X = (xs + 0.5) / S * U
Y = (ys + 0.5) / S * U

LIME = np.array([186, 255, 24]) / 255
CYAN = np.array([0, 234, 255]) / 255
MAG = np.array([255, 46, 160]) / 255
RIML = np.array([255, 40, 170]) / 255
PURP = np.array([120, 60, 255]) / 255


def norm(v):
    return v / np.linalg.norm(v)


L = norm(np.array([-0.55, -0.6, 0.6]))   # key light: upper-left front


def value_noise(scale, seed, sx=1.0, sy=1.0):
    rng = np.random.default_rng(seed)
    gw = int(128 / scale * max(sx, 1)) + 3
    gh = int(128 / scale * max(sy, 1)) + 3
    g = rng.random((gh, gw))
    u = X / scale * sx
    v = Y / scale * sy
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu = fu * fu * (3 - 2 * fu)
    fv = fv * fv * (3 - 2 * fv)
    a, b = g[j, i], g[j, i + 1]
    c, d = g[j + 1, i], g[j + 1, i + 1]
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv


def fbm(scale, seed, octaves=3, sx=1.0, sy=1.0):
    t, amp, tot = 0, 1, 0
    for o in range(octaves):
        t = t + amp * value_noise(scale / 2 ** o, seed + o, sx, sy)
        tot += amp
        amp *= 0.5
    return t / tot


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def shade(albedo, nx, ny, nz, rimL=0.55, rimR=0.75, amb=0.30, sss=0.0):
    """albedo: HxWx3; normals: HxW."""
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    # soft wrap for skin-like falloff
    diff = diff * 0.85 + 0.15 * np.clip(diff + 0.3, 0, 1)
    col = albedo * (amb + 0.95 * diff)[..., None]
    # subsurface: shadows go warm/red instead of grey
    col += albedo * ((1 - diff) * sss)[..., None] * np.array([0.55, 0.12, 0.05])
    # cool bounce from below
    col += albedo * (0.10 * np.clip(ny, 0, 1))[..., None] * CYAN
    edge = np.clip(1 - nz, 0, 1) ** 2.2
    col += (rimR * edge * np.clip(nx, 0, 1))[..., None] * CYAN
    col += (rimL * 1.15 * edge * np.clip(-nx, 0, 1) * np.clip(-ny + 0.6, 0, 1))[..., None] * RIML
    return col


def over(dst, src, mask):
    m = np.clip(mask, 0, 1)[..., None]
    return dst * (1 - m) + src * m


def ellipsoid(cx, cy, rx, ry):
    u = (X - cx) / rx
    v = (Y - cy) / ry
    d = u * u + v * v
    inside = d < 1
    nz = np.sqrt(np.clip(1 - d, 0, 1))
    n = np.sqrt(u * u + v * v + nz * nz) + 1e-6
    return inside, u / n, v / n, nz / n, d


def make_avatar(skin, hair_col, jersey, accent, hair_style, eye_col, seed, beard=False, number="10", implants=(), extras=()):
    img = np.zeros((R, R, 3))

    # ---------- cyberpunk city background ----------
    rng = np.random.default_rng(seed + 900)
    sky_t = np.clip(Y / 128, 0, 1)
    img = (np.array([0.05, 0.02, 0.10]) * (1 - sky_t[..., None]) + np.array([0.02, 0.05, 0.09]) * sky_t[..., None])
    haze = np.exp(-((Y - 92) ** 2) / (2 * 14 ** 2))
    img = img + haze[..., None] * (0.10 * PURP + 0.06 * accent)
    for layer, (fog, hmin, hmax, wmin, wmax) in enumerate([(0.55, 40, 70, 6, 13), (0.22, 58, 92, 9, 18)]):
        x = -4.0
        while x < 132:
            w = rng.uniform(wmin, wmax); t = rng.uniform(hmin, hmax)
            b = (X >= x) & (X < x + w - 0.6) & (Y > t)
            bcol = np.array([0.03, 0.035, 0.06]) * (1 - fog) + (0.12 * PURP + 0.05 * accent) * fog
            img = over(img, bcol * np.ones((R, R, 1)), b)
            # lit windows
            wn = value_noise(1.0, seed + 950 + layer * 7 + int(x))
            win = b & (np.mod(X - x, 2.6) < 1.1) & (np.mod(Y - t, 3.4) < 1.4) & (wn > 0.62) & (Y > t + 2)
            wc = [accent, CYAN, RIML, np.array([1.0, 0.75, 0.35])][rng.integers(0, 4)]
            img = over(img, wc * (0.35 + 0.25 * (1 - fog)) * np.ones((R, R, 1)), win)
            # neon sign strip on some buildings
            if rng.random() < 0.35:
                sy = t + rng.uniform(3, 12)
                sg = (X > x + 1) & (X < x + w - 2) & (np.abs(Y - sy) < 0.7)
                scol = [RIML, CYAN, accent][rng.integers(0, 3)]
                img = img + (np.exp(-((Y - sy) ** 2) / 4) * ((X > x) & (X < x + w)) * 0.25)[..., None] * scol
                img = over(img, scol * np.ones((R, R, 1)), sg)
            x += w + rng.uniform(-1.0, 2.0)
    # rain
    rain = (np.mod(X + Y * 0.28 + 13 * value_noise(4, seed + 990), 5.3) < 0.18) & (value_noise(1.4, seed + 991, sy=0.25) > 0.55)
    img = img + (rain * 0.12)[..., None] * np.array([0.6, 0.8, 1.0])
    # broken HUD ring
    rr_ = np.hypot(X - 64, Y - 60)
    ang = np.arctan2(Y - 60, X - 64)
    seg_on = (np.mod(ang + 3.3, 0.785) > 0.12)
    ring_d = np.abs(rr_ - 52)
    img = img + ((np.exp(-(ring_d / 0.9) ** 2) * seg_on * 0.85 + np.exp(-(ring_d / 6) ** 2) * 0.14))[..., None] * accent
    ring2 = np.abs(rr_ - 56.5) < 0.35
    img = over(img, accent * 0.6 * np.ones((R, R, 1)), ring2 & (np.mod(ang * 12, 1.0) < 0.5) & (ang < -2.0))

    hc_x, hc_y = 64.0, 52.0

    # ---------- torso / jersey ----------
    adx = np.abs(X - 64)
    tt = np.clip((adx - 12) / 32, 0, 1)
    trap = 86 + 15 * (tt ** 0.8 * 0.6 + smooth(0, 1, tt) * 0.4)
    dc = np.clip(adx - 42, 0, 14.9)
    delt = 115 - np.sqrt(15 ** 2 - dc ** 2)
    top = np.where(adx < 42, trap, np.maximum(trap, delt))
    tin = (Y > top) & (adx < 57)
    # normals: trapezius slope + deltoid sphere + chest
    dux = np.where(adx > 42, (adx - 42) / 15, 0.0)
    duy = np.where(adx > 42, np.clip((Y - 115) / 15, -1, 0), 0.0)
    slope = np.clip(15 / 32 * (1 - 0.3 * tt), 0, 1) * (adx > 12)
    tnx = np.sign(X - 64) * np.clip(np.where(adx > 42, dux, 0.9 * slope + 0.25 * adx / 46), -0.97, 0.97)
    tny = np.where(adx > 42, duy * 0.9, -0.55 * (1 - smooth(88, 118, Y)) * (0.4 + slope))
    tnz = np.sqrt(np.clip(1 - tnx ** 2 - tny ** 2, 0.03, 1))
    folds = 0.07 * np.sin((X - 64) * 0.33 + fbm(10, seed + 5) * 6) * smooth(96, 122, Y) + 0.05 * (fbm(0.6, seed + 6, octaves=1) - 0.5)
    stripe = (np.abs(np.mod(X - 64 + 3, 12) - 6) < 0.8) * 0.08
    jalb = jersey[None, None, :] * (1 + folds - stripe)[..., None]
    jcol = shade(jalb, tnx, tny * 0.6 - 0.35, tnz, rimL=0.7, rimR=0.9, amb=0.28)
    img = over(img, jcol, tin)

    seam = tin & (np.abs(Y - (top + 2.6)) < 0.45) & (adx > 16) & (adx < 50)
    img = img + (tin * np.exp(-((Y - (top + 2.6)) ** 2) / 2.5) * (adx > 16) * (adx < 50) * 0.35)[..., None] * accent
    img = over(img, accent * np.ones((R, R, 1)) * 0.9 + 0.1, seam)
    # ---------- neck ----------
    ndx = (X - 64) / (12.5 + 6 * smooth(82, 96, Y))
    neck = (np.abs(ndx) < 1) & (Y > 66) & (Y < 112)
    nnz = np.sqrt(np.clip(1 - ndx ** 2, 0, 1))
    ncol = shade(skin[None, None, :] * np.ones((R, R, 1)), ndx, np.zeros_like(X) + 0.1, nnz, sss=0.25, amb=0.24)
    chin_sh = 1 - 0.55 * (1 - smooth(76, 88, Y))      # shadow cast by jaw
    ncol = ncol * chin_sh[..., None]
    # sternocleidomastoid hint
    ncol = ncol * (1 - 0.08 * np.exp(-((np.abs(X - 64) - 6) ** 2) / 3) * smooth(84, 96, Y))[..., None]

    # V-neck opening
    vtop = 89
    vline = np.abs(X - 64) < (11 - (Y - vtop) * 0.85)
    neck_vis = neck & (~tin | (vline & (Y < 102)))
    img = over(img, ncol, neck_vis)
    # collar trim
    vdist = np.abs(np.abs(X - 64) - (11 - (Y - vtop) * 0.85))
    collar = tin & (vdist < 1.6) & (Y > vtop - 2) & (Y < 103)
    collar2 = tin & (np.abs(np.hypot((X - 64) / 15, (Y - 90) / 6) - 1) < 0.12) & (Y < 93)
    ccol = shade(accent[None, None, :] * np.ones((R, R, 1)), tnx, tny, tnz, amb=0.55) + accent * 0.25
    img = over(img, ccol, collar)

    # ---------- ears ----------
    for sgn in (-1, 1):
        ein, enx, eny, enz, ed = ellipsoid(hc_x + sgn * 21.5, hc_y + 3, 3.6, 6.8)
        ecol = shade(skin * np.ones((R, R, 1)) * 0.92, enx, eny, enz)
        inner = np.exp(-ed * 3) * 0.35
        ecol = ecol * (1 - inner[..., None] * (0.6 + 0.4 * (1 - skin)))
        img = over(img, ecol, ein)

    # ---------- head ----------
    dx = X - hc_x
    dy = Y - hc_y
    ry = 28.0
    v = dy / ry
    taper = 1 - 0.30 * np.clip(v, 0, 1) ** 1.6       # jaw narrowing
    rx = 22.5 * taper
    u = dx / rx
    d = u * u + v * v
    head = d < 1
    hz = np.sqrt(np.clip(1 - d, 0, 1))
    # flatten front of face a bit (more realistic than a ball)
    hz = np.clip(hz * 1.25, 0, 1)
    nn = np.sqrt(u * u + v * v + hz * hz) + 1e-6
    hnx, hny, hnz = u / nn, v / nn, hz / nn

    skin_tex = 1 + 0.04 * (fbm(3, seed + 11) - 0.5)
    alb = skin[None, None, :] * skin_tex[..., None]
    # warm cheeks / nose
    blush = np.exp(-(((np.abs(dx) - 11) ** 2) / 18 + ((dy - 9) ** 2) / 14)) * 0.10
    blush += np.exp(-(dx ** 2 / 6 + (dy - 12) ** 2 / 10)) * 0.07
    alb = alb * (1 + blush[..., None] * np.array([0.35, -0.15, -0.2]))

    # facial normal perturbations (cheekbones, brow ridge, nose)
    def bump(cx_, cy_, sx_, sy_, amp):
        g = amp * np.exp(-(((dx - cx_) ** 2) / (2 * sx_ ** 2) + ((dy - cy_) ** 2) / (2 * sy_ ** 2)))
        gx = -(dx - cx_) / sx_ ** 2 * g
        gy = -(dy - cy_) / sy_ ** 2 * g
        return gx, gy

    gx = np.zeros_like(X)
    gy = np.zeros_like(X)
    for (a, b, c, e, amp) in [
        (-0, 13, 2.2, 2.0, 2.4),   # nose tip
        (0, 7, 1.4, 5.0, 2.2),     # nose bridge
        (-9, -3, 5.0, 1.8, 1.2), (9, -3, 5.0, 1.8, 1.2),   # brow ridge
        (-12, 7, 3.5, 3.0, 1.4), (12, 7, 3.5, 3.0, 1.4),   # cheekbones
        (0, 25, 4.5, 2.6, 1.3),    # chin
        (0, 21.5, 4.5, 1.3, 0.6),  # lower lip
        (0, 18.5, 4.5, 1.0, 0.4),  # upper lip
        (-9, 1.5, 3.5, 2.0, -1.4), (9, 1.5, 3.5, 2.0, -1.4),  # eye sockets
    ]:
        bx, by = bump(a, b, c, e, amp)
        gx += bx
        gy += by
    pnx, pny, pnz = hnx - gx * 0.9, hny - gy * 0.9, hnz
    pn = np.sqrt(pnx ** 2 + pny ** 2 + pnz ** 2) + 1e-6
    pnx, pny, pnz = pnx / pn, pny / pn, pnz / pn

    hcol = shade(alb, pnx, pny, pnz, sss=0.22, amb=0.26)
    H = norm(L + np.array([0, 0, 1.0]))
    spec = np.clip(pnx * H[0] + pny * H[1] + pnz * H[2], 0, 1) ** 28
    tzone = (np.exp(-(dx ** 2 / 30 + (dy + 12) ** 2 / 40)) + np.exp(-(dx ** 2 / 4 + (dy - 11) ** 2 / 14))
             + 0.6 * np.exp(-(((np.abs(dx) - 11) ** 2) / 10 + ((dy - 6) ** 2) / 6)) + 0.5 * np.exp(-(dx ** 2 / 10 + (dy - 25) ** 2 / 4)))
    hcol += (spec * np.clip(tzone, 0, 1) * 0.42)[..., None] * np.array([1.0, 0.97, 0.92])
    # under-eye darkness, redder nose/ears skin variation
    hcol *= (1 - 0.10 * np.exp(-(((np.abs(dx) - 9) ** 2) / 10 + ((dy - 5) ** 2) / 1.6)))[..., None]
    pores = fbm(0.7, seed + 13, octaves=2)
    hcol *= (0.965 + 0.07 * pores)[..., None]

    # ambient occlusion: eye sockets, under nose, under lip, cheek hollows
    ao = np.ones_like(X)
    ao -= 0.20 * np.exp(-(((np.abs(dx) - 9) ** 2) / 14 + ((dy - 1.0) ** 2) / 5))
    ao -= 0.25 * np.exp(-((dx ** 2) / 8 + ((dy - 15.6) ** 2) / 0.9))
    ao -= 0.22 * np.exp(-((dx ** 2) / 14 + ((dy - 23.6) ** 2) / 0.9))
    ao -= 0.12 * np.exp(-(((np.abs(dx) - 14) ** 2) / 8 + ((dy - 13) ** 2) / 14))
    ao -= 0.14 * np.exp(-(((np.abs(dx) - 4.6) ** 2) / 1.3 + ((dy - 18) ** 2) / 3))   # nasolabial
    hcol = hcol * ao[..., None]

    # stubble / beard
    if beard:
        jaw = smooth(12, 18, dy) * (1 - np.exp(-((dx ** 2) / 30 + ((dy - 20.5) ** 2) / 4)))
        moust = np.exp(-((dx ** 2) / 18 + ((dy - 17.3) ** 2) / 1.2)) * 0.9
        side = smooth(4, 12, dy) * smooth(15, 19, np.abs(dx) + 0.0) * 0.8
        dens = np.clip(jaw * 0.85 + moust + side, 0, 1)
        grain = np.clip((value_noise(0.45, seed + 21) - 0.25) * 2.2, 0, 1)
        hcol = over(hcol, hcol * 0.5 + hair_col * 0.35, dens * grain * 0.9)

    img = over(img, hcol, head)

    # ---------- eyes ----------
    for sgn in (-1, 1):
        ex, ey = hc_x + sgn * 9, hc_y + 1.8
        eu = (X - ex) / 4.3
        ev = (Y - ey) / (2.0 - 0.5 * np.clip((X - ex) * sgn / 4.3, 0, 1))
        ed = eu ** 2 + ev ** 2
        eye = ed < 1
        sclera = np.array([0.86, 0.83, 0.78]) * (0.62 + 0.3 * (1 - np.clip(-(ev), 0, 1)))[..., None]
        img = over(img, sclera, eye)
        ir = np.hypot(X - (ex + sgn * 0.3), Y - (ey + 0.1))
        iris = (ir < 1.95) & eye
        icol = eye_col * (0.55 + 0.5 * smooth(0.4, 1.9, ir))[..., None]
        icol = icol * (1 - 0.5 * smooth(1.4, 1.95, ir))[..., None]
        ang = np.arctan2(Y - ey, X - ex)
        icol = icol * (0.85 + 0.3 * value_noise(0.5, seed + 70 + sgn) * 0 + 0.25 * np.abs(np.sin(ang * 9)))[..., None]
        icol = icol * (1 - 0.45 * smooth(-0.2, -1.6, Y - ey))[..., None]   # upper lid shadow
        img = over(img, icol, iris)
        pupil = (ir < 0.85) & eye
        img = over(img, np.array([0.03, 0.03, 0.04]) * np.ones((R, R, 1)), pupil)
        hl = np.hypot(X - (ex + sgn * 0.3 - 0.75), Y - (ey - 0.6)) < 0.55
        img = over(img, np.array([1, 1, 1]) * 0.95 * np.ones((R, R, 1)), hl & eye)
        # upper lid / lashes
        lid = (ed < 1.35) & (ed > 0.62) & (Y < ey + 0.2)
        img = over(img, skin * 0.18 * np.ones((R, R, 1)) + hair_col * 0.3, lid)
        # lower lid & wet line
        low = (ed < 1.25) & (ed > 0.8) & (Y > ey + 0.5)
        img = over(img, img * 0.82 + np.array([0.08, 0.03, 0.03]), low)
        # sclera shadow under upper lid
        img = over(img, img * 0.7, eye & (Y < ey - 0.9) & ~iris)
        # lid crease
        crease = np.abs(np.hypot((X - ex) / 4.8, (Y - ey + 0.6) / 3.2) - 1) < 0.10
        crease &= (Y < ey - 1.3)
        img = over(img, img * 0.78, crease)
        # brows
        bxn = (X - ex) * sgn
        by = ey - 5.2 - 1.3 * np.sin(np.clip((bxn + 5) / 11, 0, 1) * np.pi * 0.85) + 0.15 * bxn * 0
        thick = 1.25 - 0.06 * bxn
        brow = (bxn > -5) & (bxn < 6.5) & (np.abs(Y - by) < thick)
        bgrain = 0.75 + 0.5 * fbm(0.8, seed + 31 + sgn)
        bcol = hair_col * (bgrain * 0.95)[..., None]
        img = over(img, bcol, brow)

    # ---------- nostrils & mouth lines ----------
    for sgn in (-1, 1):
        nos = ((X - (hc_x + sgn * 2.3)) / 1.25) ** 2 + ((Y - (hc_y + 14.6)) / 0.7) ** 2 < 1
        img = over(img, img * 0.45, nos)
    mx = X - hc_x
    lip_y = hc_y + 20.3 + 0.012 * mx ** 2 - 0.02 * np.abs(mx) ** 1.0
    lipline = (np.abs(mx) < 6.2) & (np.abs(Y - lip_y) < 0.55)
    img = over(img, img * 0.42 + np.array([0.12, 0.02, 0.02]) * 0.3, lipline)
    upper = (np.abs(mx) < 5.8) & (Y > lip_y - 1.9 + 0.03 * mx ** 2 * 0.0) & (Y < lip_y - 0.4)
    img = over(img, img * np.array([0.86, 0.72, 0.72]), upper)
    lower = (np.abs(mx) < 5.0) & (Y > lip_y + 0.4) & (Y < lip_y + 2.6 - 0.04 * mx ** 2)
    img = over(img, img * np.array([1.04, 0.84, 0.82]) + np.array([0.03, 0, 0]), lower)
    lhl = (np.abs(mx + 1.2) < 1.6) & (np.abs(Y - (lip_y + 1.3)) < 0.45)
    img = over(img, img * 1.12, lhl)

    # ---------- hair ----------
    def crown_shade(halb, cx_off=0.0, cy_off=-3.5, rx_=23.8, ry_=28.5, rimL=0.8, rimR=0.6):
        cin_, cnx_, cny_, cnz_, _ = ellipsoid(hc_x + cx_off, hc_y + cy_off, rx_, ry_)
        return cin_, shade(halb, cnx_, cny_, cnz_, rimL=rimL, rimR=rimR, amb=0.33), cnx_, cny_

    if hair_style in ("buzz", "mohawk"):
        hairline = -12.5 + 3.5 * (dx / 20) ** 2
        zone = head & (dy < hairline + 1.0)
        grain = np.clip((value_noise(0.5, seed + 44) - 0.3) * 2.5, 0, 1)
        img = over(img, img * 0.42 + hair_col * 0.42, zone * (0.55 + 0.4 * grain) * (0.9 if hair_style == "buzz" else 0.55))
        if hair_style == "mohawk":
            ridge_top = -36 + 3 * np.abs(np.sin(dx * 1.3))
            mh = (np.abs(dx) < 4.6 - 0.02 * (dy + 30) ** 2 * 0 ) & (dy > ridge_top) & (dy < hairline + 1.5)
            mh &= (np.abs(dx) < 4.8 * np.sqrt(np.clip((dy - ridge_top) / 6, 0, 1)) + 0.0)
            strands = fbm(1.0, seed + 45, sx=3.5, sy=0.6)
            mnx = np.clip(dx / 5, -1, 1); mnz = np.sqrt(np.clip(1 - mnx ** 2, 0.05, 1))
            mcol = shade(hair_col * (0.6 + 0.8 * strands)[..., None], mnx, np.full(X.shape, -0.3), mnz, rimL=0.9, rimR=0.9, amb=0.35)
            img = over(img, mcol, mh)
    elif hair_style == "bald":
        pass
    elif hair_style in ("afro", "twists"):
        big = hair_style == "afro"
        edge = 1 - 0.10 * fbm(1.6, seed + 52, octaves=2)
        cin, cnx, cny, cnz, cd = ellipsoid(hc_x, hc_y - (11 if big else 8), 33 if big else 27.5, 31 if big else 27.5)
        hairline = -12.0 + 5 * (dx / 20) ** 2
        region = (cd < edge) & ((dy < hairline) | ~head) & (dy < 2)
        region &= ~((np.abs(dx) > 18) & (dy > -6) & head)
        if big:
            coil = np.abs(np.sin(value_noise(1.0, seed + 53) * 9 + value_noise(0.55, seed + 54) * 3))
        else:
            coil = np.abs(np.sin(X * 1.25 + 3 * value_noise(3, seed + 55) + 0.6 * np.sin(Y * 0.9)))
            coil = coil * (0.6 + 0.4 * np.abs(np.sin(Y * 1.6 + X * 0.3)))
        halb = hair_col * (0.35 + 1.25 * coil ** 1.5)[..., None]
        hcol2 = shade(halb, cnx, cny, cnz, rimL=0.9, rimR=0.8, amb=0.30)
        img = over(img, hcol2, region)
    elif hair_style in ("side", "quiff"):
        q = hair_style == "quiff"
        cin_, hc2, cnx_, cny_ = crown_shade(hair_col * (0.65 + 0.8 * fbm(1.4, seed + 42, sx=3.0, sy=0.8))[..., None],
                                           cy_off=-6.5 if q else -3.5, ry_=30.5 if q else 28.5)
        hairline = -12.5 + 3.5 * (dx / 20) ** 2
        crown = cin_ & (dy < hairline + 1.0 * (fbm(1.5, seed + 41) - 0.5)) & ((dy < -6) | (np.abs(dx) < 23))
        spec = np.exp(-((cny_ + 0.62 + 0.1 * cnx_) ** 2) / 0.012) * 0.45 * (cnx_ < 0.2)
        hc2 = hc2 + spec[..., None]
        if not q:
            part = np.abs(dx + 8 + 0.08 * (dy + 20)) < 0.5
            hc2 = np.where((part & (dy < -14))[..., None], hc2 * 0.45, hc2)
        img = over(img, hc2, crown)
    elif hair_style == "bun":
        cin_, hc2, cnx_, cny_ = crown_shade(hair_col * (0.65 + 0.8 * fbm(3.0, seed + 61, sx=0.35, sy=3.0))[..., None], ry_=29.0)
        hairline = -13 + 2.5 * (dx / 20) ** 2
        img = over(img, hc2, cin_ & (dy < hairline) )
        bin_, bnx, bny, bnz, _ = ellipsoid(hc_x, hc_y - 31, 6.5, 5.5)
        img = over(img, shade(hair_col * (0.6 + 0.8 * fbm(0.9, seed + 63))[..., None], bnx, bny, bnz, rimL=0.9, rimR=0.9), bin_)
    elif hair_style == "cap":
        din, dnx, dny, dnz, _ = ellipsoid(hc_x, hc_y - 4, 24.0, 29.0)
        dome = din & (dy < -10.5)
        capc = accent * 0.18 + jersey * 0.8
        img = over(img, shade(capc * np.ones((R, R, 1)), dnx, dny, dnz, rimL=0.9, rimR=0.9, amb=0.35), dome)
        img = over(img, img * 0.55, head & (dy >= -10.5) & (dy < -6.5))      # brim shadow on forehead
        brim = (((X - hc_x) / 25.5) ** 2 + ((Y - (hc_y - 10)) / 3.2) ** 2 < 1) & (Y > hc_y - 11.5)
        img = over(img, capc * 0.75 + accent * 0.05, brim)
        img = over(img, accent * np.ones((R, R, 1)), brim & (np.abs(Y - (hc_y - 11.2)) < 0.45))
        img = over(img, accent * np.ones((R, R, 1)), np.hypot(X - hc_x, Y - (hc_y - 31.5)) < 1.3)
    elif hair_style == "hood":
        oin, onx, ony, onz, _ = ellipsoid(hc_x, hc_y + 4, 32, 38)
        face = (((X - hc_x) / 20.0) ** 2 + ((Y - (hc_y + 3)) / 24.5) ** 2) < 1
        hood = oin & ~face & (Y < hc_y + 40)
        hood_c = shade(hair_col * (0.85 + 0.25 * fbm(4, seed + 71))[..., None], onx, ony, onz, rimL=0.9, rimR=0.9, amb=0.3)
        img = over(img, img * 0.62, face & (dy < -8))     # hood shadow over brow
        img = over(img, hood_c, hood)
        rim_d = np.abs((((X - hc_x) / 20.0) ** 2 + ((Y - (hc_y + 3)) / 24.5) ** 2) - 1)
        img = over(img, accent * np.ones((R, R, 1)) * 0.9, (rim_d < 0.06) & (dy < 12))
    if hair_style == "fade":
        top_in, tnx_, tny_, tnz_, td = ellipsoid(hc_x, hc_y - 3.5, 23.8, 28.5)
        hairline = -12.5 + 3.5 * (dx / 20) ** 2 + 1.2 * np.sin(dx * 0.9) * 0.4
        crown = top_in & (dy < hairline + 1.0 * (fbm(1.5, seed + 41) - 0.5))
        # top volume: textured crop
        strands = fbm(1.4, seed + 42, sx=3.0, sy=0.8, octaves=3)
        halb = hair_col * (0.65 + 0.8 * strands)[..., None]
        hcol2 = shade(halb, tnx_, tny_, tnz_, rimL=0.8, rimR=0.6, amb=0.35)
        spec = np.exp(-((tny_ + 0.62 + 0.1 * tnx_) ** 2) / 0.012) * 0.45 * strands ** 2 * (tnx_ < 0.2)
        hcol2 = hcol2 + spec[..., None] * np.array([1, 1, 0.95])
        img = over(img, hcol2, crown)
        # side fade (skin showing through short hair)
        fade_zone = head & (np.abs(dx) > 13.5) & (dy > hairline - 2) & (dy < 4)
        fdens = (1 - smooth(-6, 4, dy)) * smooth(13.5, 19, np.abs(dx))
        grain = (fbm(0.9, seed + 43) < 0.35 + 0.5 * fdens).astype(float)
        img = over(img, img * 0.45 + hair_col * 0.3, fade_zone * grain * 0.9)
    elif hair_style == "curly":
        edge = 1 - 0.10 * fbm(1.6, seed + 52, octaves=2)
        cin, cnx, cny, cnz, cd = ellipsoid(hc_x, hc_y - 8, 28.5, 27.5)
        hairline = -12.0 + 5 * (dx / 20) ** 2 + 0.8 * np.sin(dx * 0.7)
        region = (cd < edge) & ((dy < hairline) | ~head) & (dy < -2 + 6 * smooth(18, 24, np.abs(dx)) * 0)
        region &= ~((np.abs(dx) > 18) & (dy > -6) & head)
        c1 = value_noise(1.1, seed + 53)
        c2 = value_noise(0.6, seed + 54)
        coil = np.abs(np.sin((c1 * 9 + c2 * 3)))
        halb = hair_col * (0.35 + 1.25 * coil ** 1.5)[..., None]
        hcol2 = shade(halb, cnx, cny, cnz, rimL=0.9, rimR=0.8, amb=0.30)
        # darker near scalp edge
        hcol2 = hcol2 * (0.75 + 0.25 * smooth(0, 4, hairline - dy) * head + (~head) * 0.25)[..., None]
        img = over(img, hcol2, region)
    elif hair_style == "long":
        tin2, tnx_, tny_, tnz_, td = ellipsoid(hc_x, hc_y - 2.5, 25.5, 30)
        part = dx + 2
        hairline = -13 + 2.5 * (dx / 20) ** 2
        crown = tin2 & ((dy < hairline) | ~head) & (dy < 6)
        # hair falls behind ears to neck
        bu = dx / (25.5 - 0.10 * np.clip(dy, 0, 99))
        bottom = 30 + 3 * (fbm(1.5, seed + 62) - 0.5) * 2 - 4 * bu ** 2
        back = (np.abs(bu) < 1) & (dy > -4) & (dy < bottom) & ~head & ~((np.abs(dx) < 12.5) & (dy > 14))
        strands = fbm(3.0, seed + 61, sx=0.35, sy=3.0)
        flow = 0.6 + 0.8 * strands
        halb = hair_col * flow[..., None]
        hcol2 = shade(halb, tnx_, tny_, tnz_, rimL=0.9, rimR=0.8, amb=0.32)
        spec = np.exp(-((tnx_ + 0.3) ** 2 + (tny_ + 0.6) ** 2) / 0.06) * 0.4 * strands
        hcol2 = hcol2 + spec[..., None]
        bnz = np.sqrt(np.clip(1 - bu ** 2, 0, 1))
        bcol2 = shade(halb * 0.75, bu, np.zeros_like(X) + 0.2, bnz, rimL=0.7, rimR=0.7, amb=0.25)
        bcol2 = bcol2 * (0.55 + 0.45 * smooth(0, 8, np.abs(dx) - 12))[..., None]
        img = over(img, bcol2, back)
        img = over(img, hcol2, crown)
        # headband
        hb = ("headband" in extras) & tin2 & (np.abs(dy - (hairline + 2.2 - 3.5 * (dx / 22) ** 2)) < 1.4) & (np.abs(dx) < 23)
        hbcol = shade(accent * np.ones((R, R, 1)), tnx_, tny_, tnz_, amb=0.5) + accent * 0.3
        img = over(img, hbcol, hb)

    def seg(x0, y0, x1, y1):
        px, py = X - x0, Y - y0
        vx, vy = x1 - x0, y1 - y0
        t = np.clip((px * vx + py * vy) / (vx * vx + vy * vy + 1e-9), 0, 1)
        return np.hypot(px - t * vx, py - t * vy)

    def glow_line(pts, col, w=0.42, g=0.55, mask=None):
        nonlocal img
        dmin = np.full(X.shape, 99.0)
        for (a, b), (c, d_) in zip(pts[:-1], pts[1:]):
            dmin = np.minimum(dmin, seg(hc_x + a, hc_y + b, hc_x + c, hc_y + d_))
        m = np.ones_like(X, bool) if mask is None else mask
        img = img + (np.exp(-dmin ** 2 / 2.2) * g * m)[..., None] * col
        img = over(img, (col * 0.85 + 0.15) * np.ones((R, R, 1)), (dmin < w) & m)

    def dot(cx_, cy_, r_, col, g=0.6):
        nonlocal img
        dd = np.hypot(X - (hc_x + cx_), Y - (hc_y + cy_))
        img = img + (np.exp(-dd ** 2 / (r_ * 4)) * g)[..., None] * col
        img = over(img, (col * 0.6 + 0.4) * np.ones((R, R, 1)), dd < r_)

    def metal(mask, nx_, ny_, nz_, base=0.32):
        nonlocal img
        Hh = norm(L + np.array([0, 0, 1.0]))
        sp = np.clip(nx_ * Hh[0] + ny_ * Hh[1] + nz_ * Hh[2], 0, 1) ** 18
        mc = shade(np.array([base, base * 1.02, base * 1.1]) * np.ones((R, R, 1)), nx_, ny_, nz_, rimL=0.9, rimR=1.0, amb=0.3)
        mc = mc + (sp * 0.8)[..., None]
        img = over(img, mc, mask)

    if "circuit" in implants:
        glow_line([(9, 7), (13, 7), (15, 10), (15, 16), (12, 19)], accent, mask=head)
        glow_line([(13, 7), (17, 3)], accent, mask=head)
        dot(9, 7, 0.65, accent); dot(12, 19, 0.65, accent); dot(17, 3, 0.55, accent)
        for k in range(3):
            dot(-19.3, -7 + k * 3.0, 0.55, CYAN, g=0.5)
    if "cybereye" in implants:
        ex, ey = -9, 1.8
        dd = np.hypot(X - (hc_x + ex), Y - (hc_y + ey))
        ringm = np.abs(dd - 5.6) < 0.75
        metal(ringm & head, (X - hc_x - ex) / 6, (Y - hc_y - ey) / 6, np.full(X.shape, 0.75))
        img = img + (np.exp(-dd ** 2 / 3.0) * 0.9 * (dd < 4.4))[..., None] * RIML
        dot(ex + 0.3, ey + 0.1, 1.2, RIML, g=0.9)
        glow_line([(ex - 4, ey + 5), (ex - 6, ey + 11), (ex - 6, ey + 15)], RIML, mask=head, g=0.4)
    if "jawplate" in implants:
        pm = head & (dx > 9.5) & (dy > 13) & (dy < 23.5) & (np.hypot(dx - 4, dy - 18) > 6.5)
        metal(pm, pnx * 1.1, pny, pnz, base=0.28)
        edge_m = pm & ~(np.roll(pm, 2 * S // 2, axis=1) & np.roll(pm, -S, axis=0))
        img = over(img, accent * np.ones((R, R, 1)), edge_m)
        dot(15.5, 15.5, 0.5, accent); dot(13.5, 21.0, 0.5, accent)
    if "earpiece" in implants:
        ein = (((X - (hc_x + 22)) / 4.6) ** 2 + ((Y - (hc_y + 3)) / 7.6) ** 2) < 1
        u_ = (X - (hc_x + 22)) / 4.6; v_ = (Y - (hc_y + 3)) / 7.6
        metal(ein, u_ * 0.8, v_ * 0.8, np.sqrt(np.clip(1 - u_ ** 2 - v_ ** 2, 0.05, 1)), base=0.12)
        glow_line([(22, -2), (22, 8)], accent, w=0.5, g=0.7)
        glow_line([(19.5, 8), (14, 16), (7.5, 19)], np.array([0.5, 0.52, 0.58]), w=0.45, g=0.0)
        dot(7.5, 19, 0.9, accent, g=0.7)
    if "visor" in implants:
        vz = (np.abs(Y - (hc_y + 1.6)) < 3.0 - 0.004 * dx ** 2) & (np.abs(dx) < 22.5)
        img = over(img, img * 0.35 + accent * 0.55, vz)
        img = img + (np.exp(-((Y - (hc_y + 1.6)) ** 2) / 14) * (np.abs(dx) < 24) * 0.18)[..., None] * accent
        img = over(img, (accent * 0.4 + 0.6) * np.ones((R, R, 1)), vz & (np.abs(Y - (hc_y - 1.1 + 0.004 * dx ** 2)) < 0.4))
        img = over(img, (accent * 0.5 + 0.5) * np.ones((R, R, 1)), vz & (np.abs(Y - (hc_y + 2.0)) < 0.3) & (np.mod(X, 3) < 1.6))
    if "shades" in implants:
        for sgn in (-1, 1):
            lx = hc_x + sgn * 9
            lens = (np.abs(X - lx) < 4.6 - 0.6 * smooth(1.2, 2.4, Y - (hc_y + 1.8)) * 0) & (np.abs(Y - (hc_y + 2.0)) < 2.3 + 0.0)
            lens &= ((np.abs(X - lx) / 4.6) ** 4 + ((Y - (hc_y + 2.0)) / 2.4) ** 4) < 1
            img = over(img, np.array([0.03, 0.03, 0.05]) + accent * 0.12 * smooth(hc_y + 4, hc_y, Y)[..., None], lens)
            edge_ = lens & ~(((np.abs(X - lx) / 4.0) ** 4 + ((Y - (hc_y + 2.0)) / 1.85) ** 4) < 1)
            img = over(img, accent * np.ones((R, R, 1)), edge_)
            img = over(img, np.ones((R, R, 3)) * 0.9, lens & (np.abs(X - lx + 2 + (Y - hc_y) * 0.6) < 0.35))
        img = over(img, accent * np.ones((R, R, 1)) * 0.8, (np.abs(X - hc_x) < 4.4) & (np.abs(Y - (hc_y + 1.0)) < 0.35))
    if "mask" in implants:
        mk = head & (dy > 12.2 - 0.02 * dx ** 2) | ((np.abs(dx) < 17) & (dy > 12) & (dy < 28) & (((dx / 17) ** 2 + ((dy - 18) / 10) ** 2) < 1))
        mcol = shade(np.array([0.10, 0.11, 0.14]) * np.ones((R, R, 1)), pnx, pny, pnz, rimL=0.9, rimR=1.0, amb=0.35)
        img = over(img, mcol, mk)
        for k in (-3, 0, 3):
            img = over(img, accent * np.ones((R, R, 1)), mk & (np.abs(X - (hc_x + 7)) < 2.2) & (np.abs(Y - (hc_y + 19 + k)) < 0.4))
            img = over(img, accent * np.ones((R, R, 1)), mk & (np.abs(X - (hc_x - 7)) < 2.2) & (np.abs(Y - (hc_y + 19 + k)) < 0.4))
        img = img + (mk * 0.0)[..., None]
    if "tattoo" in implants:
        for k in range(2):
            glow_line([(-12.5 + k * 1.6, 5.5), (-12.5 + k * 1.6, 9.5)], RIML, w=0.33, g=0.35, mask=head)

    if "headband" in extras and hair_style != "long":
        hbin, hbnx, hbny, hbnz, _ = ellipsoid(hc_x, hc_y - 3, 23.2, 28.2)
        hb = hbin & (np.abs(dy - (-11.5 - 3.5 * (dx / 22) ** 2)) < 1.4)
        img = over(img, shade(accent * np.ones((R, R, 1)), hbnx, hbny, hbnz, amb=0.5) + accent * 0.3, hb)

    # ---------- jersey number badge ----------
    # small crest on chest
    crest = (((X - 84) / 4.2) ** 2 + ((Y - 106) / 5) ** 2 < 1) & tin
    img = over(img, accent * 0.85 + 0.1, crest)
    crest_in = (((X - 84) / 2.6) ** 2 + ((Y - 106) / 3.3) ** 2 < 1) & tin
    img = over(img, jersey * 0.5, crest_in)

    img = np.clip(img, 0, 1)
    # downsample (box)
    small = img.reshape(N, S, N, S, 3).mean(axis=(1, 3))
    out_ = small.copy()
    out_[:, :, 0] = 0.6 * small[:, :, 0] + 0.4 * np.roll(small[:, :, 0], -1, axis=1)
    out_[:, :, 2] = 0.6 * small[:, :, 2] + 0.4 * np.roll(small[:, :, 2], 1, axis=1)
    out_[::3] *= 0.9
    g_rng = np.random.default_rng(seed + 77)
    for _ in range(2):
        y0 = g_rng.integers(10, N - 10); hgt = g_rng.integers(1, 3); sh_ = g_rng.integers(2, 6) * (1 if g_rng.random() < .5 else -1)
        out_[y0:y0 + hgt] = np.roll(out_[y0:y0 + hgt], sh_, axis=1) * np.array([0.9, 1.05, 1.15])
    vg = np.hypot(*np.meshgrid(np.linspace(-1, 1, N), np.linspace(-1, 1, N)))
    out_ *= (1 - 0.35 * np.clip(vg - 0.75, 0, 1))[..., None]
    small = np.clip(out_, 0, 1)
    pil = Image.fromarray((small * 255).astype(np.uint8))
    q = pil.quantize(colors=200, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    return q


def hexc(h):
    h = h.lstrip('#')
    return np.array([int(h[k:k + 2], 16) for k in (0, 2, 4)]) / 255


SKIN = ['#f1c9a5', '#d9a47a', '#b07a52', '#7a4e32', '#5a3826']
HAIR = {'black': '#1a1b1e', 'brown': '#4a2d1a', 'blond': '#c9a052', 'red': '#a3431f', 'white': '#d9dce0', 'blue': '#0090c0', 'hood': '#2c343c'}
KIT = {'lime': '#baff18', 'cyan': '#00eaff', 'orange': '#ff8a3d', 'white': '#f3f6f8', 'violet': '#a77bff', 'gold': '#ffd23f', 'red': '#ff5a6e', 'black': '#00eaff'}
JERSEY = {'lime': '#1a2410', 'cyan': '#08303a', 'orange': '#3a1c0c', 'white': '#3a4048', 'violet': '#22164a', 'gold': '#3a300c', 'red': '#3c0c16', 'black': '#121519'}
CYBER = {'visor': ('visor',), 'shades': ('shades',), 'lines': ('circuit',), 'eye': ('cybereye',), 'headset': ('earpiece',), 'mask': ('mask',)}
STYLE = {'quiff': 'quiff', 'buzz': 'buzz', 'long': 'long', 'bald': 'bald', 'afro': 'afro', 'cap': 'cap', 'bun': 'bun',
         'mohawk': 'mohawk', 'twists': 'twists', 'side': 'side', 'curly': 'curly', 'hood': 'hood'}
EYES = ['#4a2e18', '#2e1c10', '#3a5a6a', '#4a5a2a', '#5a3a1a']
# Must mirror LIST in social/neon-avatars-v1.js (a01..a16): name, skin, hair style, hair colour, kit, number, extra, cyber
LIST = [
    ['Volt', 1, 'quiff', 'black', 'lime', 9, '', 'visor'],
    ['Kaptan', 2, 'buzz', 'black', 'cyan', 4, 'band', 'lines'],
    ['Maestro', 0, 'long', 'brown', 'white', 10, 'headband', 'eye'],
    ['Duvar', 3, 'bald', 'black', 'orange', 5, 'beard', 'lines'],
    ['Kanat', 4, 'afro', 'black', 'gold', 7, '', 'headset'],
    ['Kaleci', 1, 'cap', 'black', 'violet', 1, 'gloves', 'visor'],
    ['Sihirbaz', 0, 'bun', 'blond', 'red', 8, '', 'eye'],
    ['Tank', 2, 'mohawk', 'black', 'black', 6, '', 'mask'],
    ['Roket', 3, 'twists', 'black', 'lime', 11, '', 'shades'],
    ['Profesör', 0, 'side', 'white', 'cyan', 3, 'beard', 'eye'],
    ['Glitch', 1, 'curly', 'red', 'orange', 14, '', 'visor'],
    ['Neon', 2, 'mohawk', 'blue', 'violet', 99, '', 'lines'],
    ['Libero', 4, 'buzz', 'black', 'white', 2, 'beard', 'headset'],
    ['Usta', 1, 'side', 'brown', 'gold', 23, 'headband', 'shades'],
    ['Çaylak', 0, 'curly', 'blond', 'lime', 17, '', 'headset'],
    ['Gölge', 3, 'hood', 'hood', 'violet', 0, '', 'mask'],
]


def octagon_frame(rgb, accent):
    """Clip to the pool's octagon (M19 3H45L61 19V45L45 61H19L3 45V19Z on a 64 grid) and draw the neon rim."""
    n = rgb.shape[0]
    k = n / 64
    yy, xx = np.mgrid[0:n, 0:n] + 0.5
    u, v = xx / k, yy / k
    # signed distance (in 64-units) to the octagon edge: inside < 0
    d = np.maximum.reduce([3 - u, u - 61, 3 - v, v - 61,
                           (22 - u - v) / np.sqrt(2), (u - v - 42) / np.sqrt(2),
                           (v - u - 42) / np.sqrt(2), (u + v - 106) / np.sqrt(2)])
    out = rgb.astype(float) / 255
    acc = accent
    glow = np.exp(-((d + 1.6) / 1.4) ** 2) * 0.55
    out = out + glow[..., None] * acc
    rim = np.abs(d + 0.9) < 0.85
    out = np.where(rim[..., None], acc * 0.92 + 0.08, out)
    inner = np.abs(d + 2.05) < 0.22
    out = np.where(inner[..., None], np.clip(acc * 0.5 + 0.5, 0, 1), out)
    ticks = (rim & (((np.abs(v - 3) < 1.2) & (u > 19) & (u < 29)) | ((np.abs(v - 61) < 1.2) & (u > 35) & (u < 45))
                    | ((np.abs(u - 3) < 1.2) & (v > 19) & (v < 27)) | ((np.abs(u - 61) < 1.2) & (v > 37) & (v < 45))))
    out = np.where(ticks[..., None], 0.97, out)
    alpha = np.clip(0.5 - d * k, 0, 1)
    rgba = np.dstack([np.clip(out, 0, 1) * 255, alpha * 255]).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')


if __name__ == '__main__':
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'avatars', 'px')
    os.makedirs(root, exist_ok=True)
    only = os.environ.get('ONLY')
    for i, (name, sk, hair, hc, kit, num, extra, cyber) in enumerate(LIST):
        aid = 'a%02d' % (i + 1)
        if only and aid not in only.split(','):
            continue
        accent = hexc(KIT[kit])
        img = make_avatar(skin=hexc(SKIN[sk]) * 0.98, hair_col=hexc(HAIR[hc]), jersey=hexc(JERSEY[kit]) * 1.6,
                          accent=accent, hair_style=STYLE[hair], eye_col=hexc(EYES[(i * 3) % len(EYES)]) * 1.4,
                          seed=101 + i * 17, beard=(extra == 'beard'), number=str(num),
                          implants=CYBER[cyber], extras=(extra,))
        framed = octagon_frame(np.array(img), accent)
        framed.save(os.path.join(root, aid + '.webp'), lossless=True, quality=100, method=6)
        print(aid, name, os.path.getsize(os.path.join(root, aid + '.webp')))
