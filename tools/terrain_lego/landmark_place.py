# Постановка уникальной горы: реальный размер и обрезка по берегу.
# Размер: ширина подножия = реальная ширина в км × 1.3 / (км на пиксель карты).
# Обрезка: пиксели спрайта, лежащие ниже ~35% высоты над линией подножия, умножаются на маску суши
# (точка на земле под пикселем); выше — только если «столбец» стоит на суше. Подножие рвётся шумом.
import numpy as np
from PIL import Image
from scipy import ndimage as nd

REAL_KM = {'lm_etna': 40, 'lm_vesuvius': 15, 'lm_stromboli': 5, 'lm_vulcano': 5, 'lm_ararat': 45,
           'lm_olympus': 25, 'lm_olympus_bith': 35, 'lm_erciyes': 25, 'lm_elbrus': 30, 'lm_sinai': 12}
EXAG, MIN_PX = 1.3, 18          # преувеличение и минимум (px карты) для читаемости

def width_px(name, lat, px_per_deg_lon):
    kmpx = 111.32 * np.cos(np.radians(lat)) / px_per_deg_lon
    return max(MIN_PX, REAL_KM[name] * EXAG / kmpx)

def place(img, sprite, x, y, wmap, land, X0, Y0, K, anchor=0.72, seed=3):
    """img — RGBA-холст; x,y — точка в px карты относительно X0,Y0; K — px экрана на px карты; land — маска суши всей карты."""
    rng = np.random.default_rng(seed)
    w = int(wmap * K); sp = sprite.resize((w, int(sprite.height * w / sprite.width)), Image.LANCZOS)
    a = np.asarray(sp).astype(np.float32); h = a.shape[0]
    px0, py0 = x * K - w / 2, y * K - h * anchor
    yy, xx = np.mgrid[0:h, 0:w]
    mxp = ((px0 + xx) / K + X0).astype(int); myp = ((py0 + yy) / K + Y0).astype(int)
    base_row = np.array([np.nonzero(a[:, c, 3] > 40)[0].max() if (a[:, c, 3] > 40).any() else h - 1 for c in range(w)])
    myb = ((py0 + base_row[None, :]) / K + Y0).astype(int)
    soft = nd.gaussian_filter(land.astype(np.float32), 1.2)
    clip = lambda yv, xv: soft[np.clip(yv, 0, land.shape[0] - 1), np.clip(xv, 0, land.shape[1] - 1)]
    upper = np.clip((base_row[None, :] - yy) / (h * 0.35), 0, 1)
    keep = np.clip(np.maximum(clip(myp, mxp), upper * clip(myb, mxp)), 0, 1)
    n = nd.gaussian_filter(rng.standard_normal((h, w)), 4); n = (n - n.min()) / (n.max() - n.min())
    rag = np.clip((base_row[None, :] - yy) / (h * 0.18) + n * 0.6 - 0.2, 0, 1)
    a[..., 3] *= keep * rag
    img.alpha_composite(Image.fromarray(a.astype(np.uint8), 'RGBA'), (int(px0), int(py0)))
