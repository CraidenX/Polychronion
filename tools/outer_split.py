# Земли за краем: Италия и Германия — раздельно по главному хребту Альп (до правки весь участок к северу от Адриатики считался «Италией»,
#   у «Германии» была лишь полоска по чёрной линии). Италия — к югу и западу от водораздела: Бреннер — Высокий Тауэрн — Тарвизио — Изонцо — Триест;
#   остальное (Тироль, Каринтия, Штирия, Австрия, Крайна) — Германия (Священная Римская империя).
# Вызывается из mkprov.py; можно запустить и отдельно — правит синий канал готового ../ids.png: python3 -I outer_split.py
import os, json
import numpy as np
from PIL import Image, ImageDraw
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
ITALY_LL = [(10.0, 47.0), (11.5, 47.0), (12.3, 47.05), (12.8, 47.0), (13.5, 46.55), (13.6, 46.1), (13.75, 45.65), (14.2, 45.2), (14.2, 38.0), (10.0, 38.0)]
def italy_mask(W, H):
    F = json.load(open(SP + 'umap/fit.json')); KF = W / F.get('W', 2000); L0, SX, P0, SY = F['p'][0], F['p'][1] * KF, F['p'][2], F['p'][3] * KF
    im = Image.new('L', (W, H), 0); ImageDraw.Draw(im).polygon([((lo - L0) * SX, (P0 - la) * SY) for lo, la in ITALY_LL], fill=255)
    return np.asarray(im) > 0
MANG_X = 5000   # восточный берег Каспия (Мангышлак, Эмба) — к востоку от этой линии px карты «Кавказ» не бывает: это Каспийская степь
def split(oid, names):   # oid — номер земли за краем (−1 — нет); names — имена из outer.json
    it, de = names.index('Италия'), names.index('Германия')
    m = (oid == it) & ~italy_mask(oid.shape[1], oid.shape[0]); oid = oid.copy(); oid[m] = de
    ca, cs = names.index('Кавказ'), names.index('Каспийская степь'); mg = oid == ca; mg[:, :MANG_X] = False; oid[mg] = cs
    return oid, int(m.sum())
if __name__ == '__main__':
    p = SP + '../ids.png'; I = np.array(Image.open(p).convert('RGB')); b = I[..., 2].astype(int)
    oid = np.where((b >= 100) & (b < 160), b - 100, -1); names = [o[0] for o in json.load(open(SP + 'outer.json'))]
    oid2, n = split(oid, names); sel = oid2 >= 0; I[..., 2][sel] = (100 + oid2[sel]).astype(np.uint8)
    Image.fromarray(I).save(p, optimize=True); print('Италия → Германия, px:', n, '| Мангышлак → Каспийская степь')
