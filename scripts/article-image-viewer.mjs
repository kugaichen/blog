// Shared, dependency-free enhancement; original image links remain usable without JS.
function initializeImageViewer() {
  if (!window.HTMLDialogElement) return;
  const images = [...document.querySelectorAll('.article-body img')];
  if (!images.length) return;
  let dialog, stage, picture, caption, counter, zoomLabel, original;
  let index = 0, scale = 1, x = 0, y = 0, baseWidth = 0, baseHeight = 0;
  let opener, oldOverflow, oldPadding, readingPosition, generation = 0;
  const pointers = new Map();
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function paint() {
    x = clamp(x, -Math.max(0, (baseWidth * scale - stage.clientWidth) / 2), Math.max(0, (baseWidth * scale - stage.clientWidth) / 2));
    y = clamp(y, -Math.max(0, (baseHeight * scale - stage.clientHeight) / 2), Math.max(0, (baseHeight * scale - stage.clientHeight) / 2));
    picture.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    stage.classList.toggle('is-zoomed', scale > 1);
    zoomLabel.textContent = Math.round(scale * 100) + '%';
    dialog.querySelector('[data-action="out"]').disabled = scale <= 1;
    dialog.querySelector('[data-action="in"]').disabled = scale >= 8;
  }

  function fit() {
    if (!picture.naturalWidth || !stage.clientWidth) return;
    const ratio = Math.min(1, (stage.clientWidth - 24) / picture.naturalWidth, (stage.clientHeight - 24) / picture.naturalHeight);
    baseWidth = picture.naturalWidth * ratio;
    baseHeight = picture.naturalHeight * ratio;
    picture.style.width = baseWidth + 'px';
    picture.style.height = baseHeight + 'px';
    scale = 1; x = 0; y = 0;
    paint();
  }

  function zoom(value, clientX, clientY) {
    if (!baseWidth) return;
    const rect = stage.getBoundingClientRect();
    const px = clientX == null ? 0 : clientX - rect.left - rect.width / 2;
    const py = clientY == null ? 0 : clientY - rect.top - rect.height / 2;
    const next = clamp(value, 1, 8), factor = next / scale;
    x = px - (px - x) * factor;
    y = py - (py - y) * factor;
    scale = next;
    paint();
  }

  function show(next) {
    index = clamp(next, 0, images.length - 1);
    const source = images[index];
    const token = ++generation;
    pointers.clear();
    baseWidth = 0; baseHeight = 0; scale = 1; x = 0; y = 0;
    picture.hidden = true;
    paint();
    caption.textContent = source.closest('figure')?.querySelector('figcaption')?.textContent || source.alt || '论文图片';
    counter.textContent = `${index + 1} / ${images.length}`;
    original.href = source.currentSrc || source.src;
    picture.alt = source.alt;
    stage.setAttribute('aria-busy', 'true');
    dialog.querySelector('.image-viewer-status').textContent = '正在加载图片…';
    dialog.querySelector('[data-action="previous"]').disabled = index === 0;
    dialog.querySelector('[data-action="next"]').disabled = index === images.length - 1;
    picture.onload = () => {
      if (token !== generation) return;
      stage.setAttribute('aria-busy', 'false');
      dialog.querySelector('.image-viewer-status').textContent = '';
      picture.hidden = false;
      fit();
    };
    picture.onerror = () => {
      if (token !== generation) return;
      stage.setAttribute('aria-busy', 'false');
      dialog.querySelector('.image-viewer-status').textContent = '图片暂时无法加载，可尝试打开原图。';
    };
    picture.src = original.href;
  }

  function create() {
    dialog = document.createElement('dialog');
    dialog.className = 'image-viewer';
    dialog.setAttribute('aria-label', '图片浏览');
    dialog.innerHTML = `<div class="image-viewer-shell">
      <header class="image-viewer-toolbar">
        <div class="image-viewer-navigation"><button type="button" data-action="previous" aria-label="上一张图片" title="上一张（←）">←</button><span class="image-viewer-count" aria-live="polite"></span><button type="button" data-action="next" aria-label="下一张图片" title="下一张（→）">→</button></div>
        <div class="image-viewer-zoom"><button type="button" data-action="out" aria-label="缩小图片" title="缩小（−）">−</button><output class="image-viewer-scale" aria-label="相对适应窗口的缩放比例">100%</output><button type="button" data-action="in" aria-label="放大图片" title="放大（+）">+</button><button type="button" data-action="fit" title="适应窗口（0）">适应窗口</button></div>
        <div class="image-viewer-actions"><a class="image-viewer-original" target="_blank" rel="noopener noreferrer">原图 ↗</a><button type="button" data-action="close" aria-label="关闭图片浏览" title="关闭（Esc）" autofocus>×</button></div>
      </header>
      <div class="image-viewer-stage"><img class="image-viewer-picture" draggable="false" alt=""><p class="image-viewer-status" role="status"></p></div>
      <div class="image-viewer-caption"></div>
    </div>`;
    document.body.append(dialog);
    stage = dialog.querySelector('.image-viewer-stage');
    picture = dialog.querySelector('.image-viewer-picture');
    caption = dialog.querySelector('.image-viewer-caption');
    counter = dialog.querySelector('.image-viewer-count');
    zoomLabel = dialog.querySelector('.image-viewer-scale');
    original = dialog.querySelector('.image-viewer-original');
    dialog.addEventListener('click', event => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'close' || event.target === dialog) dialog.close();
      if (action === 'previous') show(index - 1);
      if (action === 'next') show(index + 1);
      if (action === 'in') zoom(scale * 1.5);
      if (action === 'out') zoom(scale / 1.5);
      if (action === 'fit') fit();
    });
    dialog.addEventListener('close', () => {
      pointers.clear();
      document.body.style.overflow = oldOverflow;
      document.body.style.paddingRight = oldPadding;
      opener?.focus({ preventScroll: true });
      window.scrollTo({ ...readingPosition, behavior: 'instant' });
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Tab') {
        const controls = [...dialog.querySelectorAll('button:not(:disabled), a[href]')];
        const current = controls.indexOf(document.activeElement);
        if (current < 0 || (!event.shiftKey && current === controls.length - 1) || (event.shiftKey && current === 0)) {
          event.preventDefault();
          controls[event.shiftKey ? controls.length - 1 : 0].focus();
        }
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const commands = { ArrowLeft: () => show(index - 1), ArrowRight: () => show(index + 1), '+': () => zoom(scale * 1.5), '=': () => zoom(scale * 1.5), '-': () => zoom(scale / 1.5), '0': fit };
      if (commands[event.key]) { event.preventDefault(); commands[event.key](); }
    });
    stage.addEventListener('wheel', event => {
      event.preventDefault();
      zoom(scale * Math.exp(-clamp(event.deltaY, -100, 100) * .004), event.clientX, event.clientY);
    }, { passive: false });
    stage.addEventListener('dblclick', event => zoom(scale > 1 ? 1 : 2.5, event.clientX, event.clientY));
    stage.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointermove', event => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const before = [...pointers.values()];
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = [...pointers.values()];
      if (after.length === 2) {
        const distance = pair => Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y);
        const cx = (before[0].x + before[1].x) / 2, cy = (before[0].y + before[1].y) / 2;
        if (distance(before) > 0) zoom(scale * distance(after) / distance(before), cx, cy);
        x += (after[0].x + after[1].x) / 2 - cx;
        y += (after[0].y + after[1].y) / 2 - cy;
      } else if (after.length === 1 && scale > 1) {
        x += event.clientX - previous.x;
        y += event.clientY - previous.y;
      }
      paint();
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      stage.addEventListener(name, event => pointers.delete(event.pointerId));
    }
    new ResizeObserver(() => { if (dialog.open) fit(); }).observe(stage);
  }

  images.forEach((image, number) => {
    const anchor = image.closest('a');
    const trigger = anchor || image;
    if (!anchor) { image.tabIndex = 0; image.setAttribute('role', 'button'); }
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-label', '放大图片：' + (image.alt || `第 ${number + 1} 张`));
    trigger.title = '点击放大图片';
    image.classList.add('image-viewer-trigger');
    const open = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (!dialog) create();
      opener = trigger;
      readingPosition = { left: scrollX, top: scrollY };
      window.scrollTo({ ...readingPosition, behavior: 'instant' });
      oldOverflow = document.body.style.overflow;
      oldPadding = document.body.style.paddingRight;
      const gutter = innerWidth - document.documentElement.clientWidth;
      if (gutter) document.body.style.paddingRight = (parseFloat(getComputedStyle(document.body).paddingRight) + gutter) + 'px';
      document.body.style.overflow = 'hidden';
      dialog.showModal();
      window.scrollTo({ ...readingPosition, behavior: 'instant' });
      show(number);
    };
    trigger.addEventListener('click', open);
    if (!anchor) trigger.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') open(event);
    });
  });
}

export function renderImageViewer() {
  return `<style>
.image-viewer-trigger { cursor: zoom-in; }
.image-viewer { box-sizing: border-box; width: calc(100vw - 48px); height: calc(100dvh - 48px); max-width: 1800px; max-height: none; padding: 0; border: 1px solid #d9d9d0; border-radius: 10px; background: #fdfcf9; color: #242822; box-shadow: 0 24px 90px #151d1740; }
.image-viewer::backdrop { background: #1b241cd1; }
.image-viewer-shell { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: 100%; }
.image-viewer-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; border-bottom: 1px solid #dedfd6; font: 15px/1.4 'Source Sans 3', sans-serif; }
.image-viewer-navigation, .image-viewer-zoom, .image-viewer-actions { display: flex; align-items: center; gap: 6px; }
.image-viewer button, .image-viewer-original { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; box-sizing: border-box; padding: 6px 12px; border: 1px solid transparent; border-radius: 5px; background: transparent; color: inherit; font: inherit; text-decoration: none; cursor: pointer; }
.image-viewer button:hover:not(:disabled), .image-viewer-original:hover { background: #e9eee6; color: #276554; }
.image-viewer button:focus-visible, .image-viewer a:focus-visible { outline: 2px solid #276554; outline-offset: 2px; }
.image-viewer button:disabled { opacity: .3; cursor: default; }
.image-viewer [data-action="close"] { font-size: 26px; }
.image-viewer-count, .image-viewer-scale { min-width: 64px; text-align: center; font-variant-numeric: tabular-nums; }
.image-viewer-stage { position: relative; display: flex; align-items: center; justify-content: center; overflow: hidden; min-height: 0; touch-action: none; user-select: none; background: #fff; }
.image-viewer-picture { display: block; flex: none; max-width: none; max-height: none; object-fit: contain; transform-origin: center; }
.image-viewer-picture[hidden] { display: none; }
.image-viewer-stage.is-zoomed { cursor: grab; }
.image-viewer-stage.is-zoomed:active { cursor: grabbing; }
.image-viewer-status { position: absolute; margin: 24px; font: 16px/1.5 sans-serif; }
.image-viewer-caption { margin: 0; padding: 12px 20px; border-top: 1px solid #dedfd6; max-height: 18dvh; overflow: auto; text-align: center; color: #526052; font: 15px/1.5 'Source Sans 3', sans-serif; overflow-wrap: anywhere; }
html[data-theme="dark"] .image-viewer { border-color: rgba(232, 229, 222, 0.16); background: #20201d; color: #e8e5de; }
html[data-theme="dark"] .image-viewer-toolbar { border-bottom-color: rgba(232, 229, 222, 0.14); }
html[data-theme="dark"] .image-viewer button:hover:not(:disabled), html[data-theme="dark"] .image-viewer-original:hover { background: rgba(110, 184, 154, 0.14); color: #6eb89a; }
html[data-theme="dark"] .image-viewer-caption { border-top-color: rgba(232, 229, 222, 0.14); color: #bcb8ae; }
@media (max-width: 640px) {
  .image-viewer { width: 100vw; height: 100dvh; max-width: none; margin: 0; border: 0; border-radius: 0; }
  .image-viewer-toolbar { display: grid; grid-template-columns: 1fr auto; gap: 0; padding: max(6px, env(safe-area-inset-top)) 8px 6px; }
  .image-viewer-zoom { grid-row: 2; grid-column: 1 / -1; justify-content: center; border-top: 1px solid #dedfd6; margin-top: 4px; }
  .image-viewer-actions { grid-row: 1; grid-column: 2; }
  .image-viewer-caption { padding: 10px 16px max(10px, env(safe-area-inset-bottom)); font-size: 14px; }
}
@media print { .image-viewer { display: none !important; } }
</style><script>(${initializeImageViewer.toString()})();</script>`;
}
