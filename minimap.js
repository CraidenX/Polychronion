// Мини-карта для Polychronion. Подключение: <script src="minimap.js"></script> после основного скрипта.
// Использует UI.view {x,y,z}, clampView(), applyView(), MAPINFO.W/H и элемент #mapwrap.
(function () {
  const CFG = { w: 300, img: 'minimap_geo.jpg', imgPol: 'minimap_pol.jpg', margin: 12 };   // W4: картинка — по режиму основной карты
  function init() {
    const wrap = document.getElementById('mapwrap'), host = document.getElementById('minibox');   // в столбце сведений, под последними вестями
    if (!wrap || !host || typeof UI === 'undefined' || typeof MAPINFO === 'undefined' || !host.clientWidth) return setTimeout(init, 300);
    CFG.w = Math.min(320, host.clientWidth - 20); const H = Math.round(CFG.w * MAPINFO.H / MAPINFO.W);
    const box = document.createElement('div');
    box.id = 'minimap';
    box.style.cssText = `position:relative;margin:0 auto;width:${CFG.w}px;height:${H}px;` +
      'border:2px solid #c9a96a;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.6);overflow:hidden;z-index:50;cursor:pointer;background:#123';
    const cv = document.createElement('canvas'); cv.width = CFG.w; cv.height = H; cv.style.display = 'block';
    box.appendChild(cv);
    host.appendChild(box);
    const ctx = cv.getContext('2d'), img = new Image(), imgPol = new Image(); img.src = CFG.img; imgPol.src = CFG.imgPol;
    const k = CFG.w / MAPINFO.W;
    let last = '';
    function draw() {
      const v = UI.view, W = wrap.clientWidth, Hh = wrap.clientHeight;
      const pol = UI.mapMode === 'pol', dyn = pol && typeof polMini === 'function' ? polMini(img) : null, src = pol ? (dyn || imgPol) : img;   // политическая — по текущим владельцам (игра), до того — картинка
      const key = [v.x, v.y, v.z, W, Hh, src.complete !== false, pol, dyn ? dyn.ver : 0].join(',');
      if (key !== last) {
        last = key;
        ctx.clearRect(0, 0, cv.width, cv.height);
        if (src.complete !== false && (src.naturalWidth || src.width)) ctx.drawImage(src, 0, 0, cv.width, cv.height);
        // рамка обзора: видимая область в px карты → px мини-карты
        const x0 = -v.x / v.z * k, y0 = -v.y / v.z * k, w = W / v.z * k, h = Hh / v.z * k;
        ctx.fillStyle = 'rgba(255,240,200,.12)'; ctx.fillRect(x0, y0, w, h);
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.5; ctx.strokeRect(x0 + .5, y0 + .5, Math.max(w - 1, 2), Math.max(h - 1, 2));
      }
      requestAnimationFrame(draw);
    }
    function goTo(e) {
      const r = cv.getBoundingClientRect(), mx = (e.clientX - r.left) / k, my = (e.clientY - r.top) / k;
      const v = UI.view; v.x = wrap.clientWidth / 2 - mx * v.z; v.y = wrap.clientHeight / 2 - my * v.z;
      clampView(); applyView();
    }
    let drag = false;
    cv.addEventListener('mousedown', e => { drag = true; goTo(e); e.stopPropagation(); e.preventDefault(); });
    window.addEventListener('mousemove', e => { if (drag) goTo(e); });
    window.addEventListener('mouseup', () => { drag = false; });
    cv.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    // щелчок по мини-карте не должен выбирать провинцию под ней
    ['click', 'mouseup', 'pointerdown', 'pointerup', 'dblclick'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
    window.MINIMAP = { box, redraw: () => { last = ''; } };
    requestAnimationFrame(draw);
  }
  init();
})();
