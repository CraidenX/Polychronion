# U8: расстояние от игровой области (px карты) — для краёв карты. Игровая область — суша зоны (masks.npz zone) и море в пределах 85 px от неё.
#   0 — внутри; 0–55 — полоса за краем (рельеф, цепи и леса как в зоне, но в сепии); дальше — плавный переход (50–90) в однотонный фон без рельефа.
# Выход: umap/outerD0.npy (расстояние от игровой области), umap/outerD.npy (для заливки краёв: море = 0, кромка берега — сепия) (float16, 1× карты). Запуск первым — до mkrivgraph.py, mkcoast.py, mkterrain_sprites.py, mkwater.py, mkgrad.py.
import os
import numpy as np
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
m = np.load(SP + 'umap/masks.npz'); land, zone = m['land'], m['zone']
A = zone | (~land & (nd.distance_transform_edt(~zone) <= 85))
D = nd.distance_transform_edt(~A)
np.save(SP + 'umap/outerD0.npy', D.astype(np.float16))   # исходное расстояние: спрайты, леса и реки — только в полосе 55 px (как было)
# Л5: море за краем — как в игровой области (Чёрное, Средиземное — полностью видны); чужая суша — в тумане,
#     но у моря остаётся кромка берега: ≤ 4 px — только сепия (без заливки фоном), к 11 px — уже фон
# Y7: открыта только широкая вода (моря, крупные озёра) и вода игровой области; узкие русла рек за краем — в тумане, без «коридора» с берегами
wat = nd.binary_opening(~land, iterations=4) | (~land & A)
cd = nd.distance_transform_edt(~wat)   # расстояние от открытой воды
D = np.where(wat, 0, np.minimum(D, np.maximum(8, 8 + (cd - 4) * 12)))
D = D.astype(np.float16)
np.save(SP + 'umap/outerD.npy', D)
print('U8: игровая область, % карты', round(100 * float(A.mean()), 1), 'полоса 0–55 px, % карты', round(100 * float(((D > 0) & (D <= 55)).mean()), 1))
