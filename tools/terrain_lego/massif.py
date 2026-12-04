# Составной горный массив из деталей-вершин.
# Идея: одна «гора» на карте = 3–9 вершин, сложенных по оси хребта, с рядом заднего плана,
# профилем высоты (выше в середине) и общим растворённым подножием. Вершины ставятся
# перекрываясь, поэтому стыков между ними не видно, а сочетаний — практически бесконечно.
import glob, numpy as np
from PIL import Image
from scipy import ndimage as nd

def load(n):
    return [Image.open(f).convert('RGBA') for f in sorted(glob.glob(f'art/{n}/peak_*.png'), key=lambda s: int(s.split('_')[-1][:-4]))]

def _fade(a, frac, rng):
    h = a.shape[0]
    f = np.clip((1 - np.linspace(0, 1, h)) / frac, 0, 1)[:, None]
    n = nd.gaussian_filter(rng.standard_normal(a.shape[:2]), 3)
    n = (n - n.min()) / (n.max() - n.min() + 1e-6)
    a[..., 3] *= np.clip(f * (0.55 + 0.9 * n), 0, 1)

def compose(peaks, rng, n=None, length=1.0, angle=0.0, base_w=110, haze=(0.78, 0.80, 0.86)):
    """peaks — список вершин; length — длина массива в ширинах вершины; angle — наклон оси (рад, + вниз вправо).
    Возвращает (RGBA-картинка массива, (ax, ay) — точка привязки: середина подножия)."""
    n = n or int(rng.integers(3, 8))
    W = int(base_w * (1.2 + length * 1.3) + base_w * 2)
    H = int(base_w * 2.4 + abs(np.sin(angle)) * W * 0.5)
    canvas = np.zeros((H, W, 4), np.float32)
    cx, cy = W / 2, H * 0.78
    parts = []
    # передний ряд по оси, задний ряд — выше и мельче, чуть в дымке
    for row, (cnt, dy, sc, hz) in enumerate([(max(2, n // 2), -0.18, 0.72, 0.30), (n, 0.0, 1.0, 0.0)]):
        ts = (np.linspace(-0.5, 0.5, cnt) + rng.normal(0, 0.25 / max(cnt, 1), cnt)) if cnt > 1 else np.zeros(1)
        top = rng.uniform(-0.25, 0.25)                                 # самая высокая точка не всегда в центре
        for t in ts:
            prof = 1 - 0.45 * min(1, abs(t - top) * 2) ** 1.4
            s = base_w * sc * prof * rng.uniform(0.85, 1.15)
            x = cx + t * length * base_w * 0.9 * np.cos(angle) + rng.normal(0, base_w * 0.06)
            y = cy + t * length * base_w * 0.9 * np.sin(angle) + dy * base_w + rng.normal(0, base_w * 0.05)
            parts.append((y, x, s, hz, peaks[int(rng.integers(len(peaks)))]))
    parts.sort(key=lambda p: p[0])                                   # от дальних к ближним
    for y, x, s, hz, sp in parts:
        w = max(8, int(s)); sp = sp.resize((w, int(sp.height * w / sp.width)), Image.LANCZOS)
        a = np.asarray(sp).astype(np.float32)
        if hz: a[..., :3] = a[..., :3] * (1 - hz) + np.array(haze) * 255 * hz * (a[..., :3].mean(2, keepdims=True) / 200)
        _fade(a, 0.30, rng)
        x0, y0 = int(x - w / 2), int(y - a.shape[0] * 0.80)
        ys, xs = slice(max(0, y0), min(H, y0 + a.shape[0])), slice(max(0, x0), min(W, x0 + w))
        sub = a[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0]
        al = sub[..., 3:] / 255
        dst = canvas[ys, xs]
        dst[..., :3] = dst[..., :3] * (1 - al) + sub[..., :3] * al
        dst[..., 3:] = dst[..., 3:] + (255 - dst[..., 3:]) * al
    # обрезать пустоту
    m = canvas[..., 3] > 2
    yy, xx = np.nonzero(m)
    y0, y1, x0, x1 = yy.min(), yy.max() + 1, xx.min(), xx.max() + 1
    img = Image.fromarray(np.clip(canvas[y0:y1, x0:x1], 0, 255).astype(np.uint8), 'RGBA')
    return img, (cx - x0, cy - y0)

if __name__ == '__main__':
    rng = np.random.default_rng(1)
    S = load('parts_summits')
    ground = np.asarray(Image.open('kit/textures/steppe.webp').convert('RGB').resize((600, 600))).astype(np.uint8)
    bg = Image.fromarray(np.tile(ground, (2, 4, 1))[:900, :1800]).convert('RGBA')
    specs = [(3, 0.6, 0), (5, 1.4, 0), (8, 2.6, 0), (6, 2.0, 0.35), (6, 2.0, -0.35), (4, 1.0, 0.15),
             (7, 2.2, 0.05), (9, 3.2, -0.1)]
    for i, (n, L, a) in enumerate(specs):
        im, (ax, ay) = compose(S, rng, n, L, a, base_w=150)
        X = 60 + (i % 4) * 430 + 190; Y = 300 + (i // 4) * 420
        bg.alpha_composite(im, (int(X - ax), int(Y - ay)))
    bg.convert('RGB').save('massif_demo.jpg', quality=90)
    print('ok')
