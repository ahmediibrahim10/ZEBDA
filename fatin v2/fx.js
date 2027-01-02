// حركات وطرق عرض فطين (إضافة مستقلة لا تغيّر منطق التطبيق)
(() => {
  const app = document.getElementById('app');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const load = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const make = (cls, text, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = text; b.onclick = onClick;
    return b;
  };
  const io = !calm && 'IntersectionObserver' in window && new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.remove('fx-wait'); io.unobserve(e.target); }
  }), { threshold: 0.1 });
  let lastPage = '';

  function enhance() {
    // طريقة عرض المهارات: قائمة أو بطاقات
    app.querySelectorAll('.list:not([data-fx])').forEach((list) => {
      list.dataset.fx = 1;
      const bar = document.createElement('div');
      bar.className = 'fx-switch';
      const set = (mode) => {
        list.classList.toggle('fx-grid', mode === 'grid');
        [...bar.children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === mode));
        save('fateen-view', mode);
      };
      [['list', 'قائمة'], ['grid', 'بطاقات']].forEach(([m, t]) => {
        const b = make('', t, () => set(m)); b.dataset.m = m; bar.append(b);
      });
      list.before(bar);
      set(load('fateen-view') || 'list');
    });

    // وضع التركيز أثناء الحل
    const solving = app.querySelector('.shell .opts');
    let focus = document.getElementById('fx-focus');
    if (solving && !focus) {
      focus = make('', 'وضع التركيز', () => {
        focus.textContent = document.body.classList.toggle('fx-focus') ? 'إنهاء التركيز' : 'وضع التركيز';
      });
      focus.id = 'fx-focus';
      document.body.append(focus);
    } else if (!solving && focus) {
      focus.remove(); document.body.classList.remove('fx-focus');
    }

    // انتقال عند تغيير الصفحة
    const title = app.querySelector('.app-topbar h2, .nav-links .on');
    const page = title ? title.textContent : '';
    const view = app.querySelector('.view');
    if (page !== lastPage && !calm) (view || app).animate(
      [{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, easing: 'ease-out' });
    lastPage = page;

    // ظهور البطاقات مع التمرير
    if (io) app.querySelectorAll(':scope > :not(header):not(.shell) .box').forEach((el) => {
      if (el.dataset.seen) return;
      el.dataset.seen = 1;
      if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('fx-wait'); io.observe(el); }
    });
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; enhance(); });
  }).observe(app, { childList: true, subtree: true });

  // تبديل ناعم بين الفاتح والداكن
  new MutationObserver(() => {
    document.body.classList.add('fx-theme');
    setTimeout(() => document.body.classList.remove('fx-theme'), 450);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('fx-focus')) document.getElementById('fx-focus')?.click();
  });
  enhance();
})();
