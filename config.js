const SB_URL = 'https://nlqmmcvechwzqywsufbh.supabase.co';
const SB_KEY = 'sb_publishable__VUQakl9fCaSKxoUXHRYXw_1xZZO14J';
// يُقرأ قبل إنشاء العميل لأنه يمسح الرابط بعد قراءته
const IS_RECOVERY = location.hash.includes('type=recovery');
// الجلسة محفوظة على الجهاز حتى يسجّل المستخدم خروجه
const sb = SB_URL && SB_KEY && window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;

// يسمح بعناصر الرسم فقط في SVG القادم من قاعدة البيانات
const SVG_TAGS = ['svg', 'g', 'path', 'line', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'text', 'tspan', 'defs', 'marker', 'title'];
function cleanSvg(src) {
  const root = new DOMParser().parseFromString(String(src || ''), 'image/svg+xml').documentElement;
  if (root.nodeName !== 'svg') return '';
  [root, ...root.querySelectorAll('*')].forEach((el) => {
    if (!SVG_TAGS.includes(el.nodeName)) return el.remove();
    [...el.attributes].forEach((a) => {
      const bad = /^on|href|^style$/i.test(a.name) || /url\(\s*['"]?(?!#)/i.test(a.value);
      if (bad) el.removeAttribute(a.name);
    });
  });
  root.setAttribute('class', 'diagram');
  return new XMLSerializer().serializeToString(root);
}
