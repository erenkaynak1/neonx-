'''Kupa çizimlerini (f1.exr: kupa, f2.exr: zeminli) renk, neon halesi ve saydamlıkla birleştirir: kupa-v2.webp
Gerekenler: numpy, scipy, pillow, openexr'''
import numpy as np
import OpenEXR
from PIL import Image
from scipy.ndimage import gaussian_filter


def oku(f):
    with OpenEXR.File(f) as x:
        c = x.channels()
        k = next(iter(c))
        a = c[k].pixels if k in ('RGBA', 'RGB') else np.stack([c[q].pixels for q in 'RGBA'], -1)
    return np.asarray(a, np.float32)


def bula(a, s):
    return gaussian_filter(a, (s, s, 0), mode='constant', truncate=3.5)


def ton(x):  # yumuşak omuz; parlak neonun rengini korur
    m = x.max(-1, keepdims=True)
    h = x / np.maximum(m, 1e-5) * (1 - np.exp(-m * 1.25))
    y = np.clip(h * .62 + (1 - np.exp(-x * 1.25)) * .38, 0, 1)
    return np.where(y <= .0031308, 12.92 * y, 1.055 * np.power(y, 1 / 2.4) - .055)


def egri(s):
    return np.clip(s + (s - s * s) * (s - .42) * .55, 0, 1)


kupa, zemin = oku('f1.exr'), oku('f2.exr')
al, rgb = np.clip(kupa[..., 3:], 0, 1), kupa[..., :3]
H, W = al.shape[:2]
o = W / 1000
# hale neondan gelir, metal parlamasından değil
parlak = np.maximum(rgb - 1, 0)
parlak = parlak / (1 + parlak.max(-1, keepdims=True) * .12)
doy = 1 - rgb.min(-1, keepdims=True) / np.maximum(rgb.max(-1, keepdims=True), 1e-4)
parlak = parlak * (.1 + .9 * np.clip((doy - .25) / .4, 0, 1))
g = bula(parlak, 4 * o) * .16 + bula(parlak, 14 * o) * .1 + bula(parlak, 42 * o) * .07 + bula(parlak, 105 * o) * .05
renk = egri(ton(rgb + g))
oa = np.clip(np.maximum(al, ton(g).max(-1, keepdims=True)), 0, 1)
on = np.where(al > .999, renk, np.clip(renk / np.maximum(oa, 1e-3), 0, 1))
# zeminin kupaya yakın kısmı, parlaklığı kadar
k = W / 500
yy, xx = np.mgrid[0:H, 0:W] / k
m = np.clip(1 - np.sqrt(((xx - 253) / 215) ** 2 + ((yy - 500) / 88) ** 2), 0, 1)[..., None]
m = m * m * (3 - 2 * m)
z = egri(ton(np.maximum(zemin[..., :3] - .006, 0) * 1.35))
zm = z.max(-1, keepdims=True)
za = zm * m
ca = oa + za * (1 - oa)
c = (on * oa + z / np.maximum(zm, 1e-3) * za * (1 - oa)) / np.maximum(ca, 1e-4)
# hale resmin kenarında kesilmesin
kenar = [np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / 90, 0, 1) for n in (H, W)]
ky, kx = (t * t * (3 - 2 * t) for t in kenar)
ca = ca * np.minimum(1, np.outer(ky, kx)[..., None] + (ca > .98))
im = Image.fromarray((np.clip(np.concatenate([c, ca], -1), 0, 1) * 255 + .5).astype('uint8'), 'RGBA').crop((20, 70, W - 20, H - 6))
im.resize((840, round(840 * im.height / im.width)), Image.LANCZOS).save('kupa-v2.webp', quality=82, method=6)
