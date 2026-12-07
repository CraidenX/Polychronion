# U8: расстояние от игровой области (px карты) — для краёв карты. Игровая область — суша зоны (masks.npz zone) и море в пределах 85 px от неё.
#   0 — внутри; 0–55 — полоса за краем (рельеф, цепи и леса как в зоне, но в сепии); дальше — плавный переход (50–90) в однотонный фон без рельефа.
# Выход: umap/outerD.npy (float16, 1× карты). Запуск первым — до mkrivgraph.py, mkcoast.py, mkterrain_sprites.py, mkwater.py, mkgrad.py.
import os
import numpy as np
from scipy import ndimage as nd
SP = os.path.dirname(os.path.abspath(__file__)) + '/'
m = np.load(SP + 'umap/masks.npz'); land, zone = m['land'], m['zone']
A = zone | (~land & (nd.distance_transform_edt(~zone) <= 85))
D = nd.distance_transform_edt(~A).astype(np.float16)
np.save(SP + 'umap/outerD.npy', D)
print('U8: игровая область, % карты', round(100 * float(A.mean()), 1), 'полоса 0–55 px, % карты', round(100 * float(((D > 0) & (D <= 55)).mean()), 1))
