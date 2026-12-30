// منطق تطبيق الزبده - تدريب القدرات الكمي
const $ = document.getElementById('app');
const LETTERS = ['أ', 'ب', 'ج', 'د'];
const DIFF_LABEL = { easy: 'سهل', medium: 'متوسط', hard: 'صعب' };
const DAY = 864e5;

const ar = (n) => Number(n).toLocaleString('ar-EG', { useGrouping: false });
const today = () => new Date().toLocaleDateString('en-CA');
const later = (n) => new Date(Date.now() + n * DAY).toLocaleDateString('en-CA');

const load = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : d;
  } catch (e) {
    return d;
  }
};
const put = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {}
};

// ترحيل البيانات القديمة المعتمدة على الفهرس الرقمي إلى المعرفات الثابتة
function migrateOldData() {
  if (localStorage.getItem('qdmigrated')) return;
  const oldDone = load('qd2', {});
  const newDone = {};
  Object.keys(oldDone).forEach((k) => {
    const key = /^\d+$/.test(k) ? 'q' + (+k + 1) : k;
    newDone[key] = oldDone[k];
  });
  put('qd2', newDone);

  const oldRev = load('qdrev', {});
  const newRev = {};
  Object.keys(oldRev).forEach((k) => {
    const key = /^\d+$/.test(k) ? 'q' + (+k + 1) : k;
    newRev[key] = oldRev[k];
  });
  put('qdrev', newRev);

  const oldFlags = load('qdflag', []);
  const newFlags = oldFlags.map((k) => (typeof k === 'number' || /^\d+$/.test(k) ? 'q' + (+k + 1) : k));
  put('qdflag', newFlags);

  const oldLog = load('qdlog', {});
  const newLog = {};
  Object.keys(oldLog).forEach((d) => {
    newLog[d] = (oldLog[d] || []).map((k) => (typeof k === 'number' || /^\d+$/.test(k) ? 'q' + (+k + 1) : k));
  });
  put('qdlog', newLog);
  localStorage.setItem('qdmigrated', '1');
}
migrateOldData();

// الحالة العامة
let done = load('qd2', {});
let rev = load('qdrev', {});
let log = load('qdlog', {});
let flags = load('qdflag', []);
let examDay = load('qdexam', '');
let mine = load('qdmine', []);
let times = load('qdtime', {});
let examHistory = load('qdhistory', []);
let mistakeCounts = load('qd_mcounts', {});
let autoMistakes = localStorage.getItem('qd_auto_mistakes') === '1';
let user = load('qduser', null);
let theme = localStorage.getItem('qdtheme') || 'auto';

// حالة الجلسة الحالية
let list = [];
let idx = 0;
let picks = [];
let elims = [];
let answerChanges = [];
let step = 0;
let end = 0;
let timer = null;
let inside = false;
let tab = 'dash';
let place = false;
let sure = false;
let scratchOpen = false;
let qStart = 0;
let qTimes = [];
let examCfg = null;
let friendChallenge = null;
let trainFilter = 'all';
let reviewFilter = 'all';
let builderCfg = { skills: SKILLS.map((s) => s.id), count: 15, pace: 60, diff: 'all' };
let qScale = +(localStorage.getItem('qdfont') || 1);
let confirmQuit = false;
let qmapOpen = false;
let scratchTool = 'pen';
let scratchColor = 'ink';
let scratchSize = 3;
let scratchHistory = [];
let scratchImg = null;

function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function setFontScale(delta) {
  if (delta === 0) qScale = 1;
  else qScale = Math.min(1.35, Math.max(0.85, +(qScale + delta).toFixed(2)));
  localStorage.setItem('qdfont', String(qScale));
  document.documentElement.style.setProperty('--q-scale', String(qScale));
}
document.documentElement.style.setProperty('--q-scale', String(qScale));

function formatMath(text) {
  if (!text) return '';
  let out = String(text);
  const frac = (a, b) => `<span class="frac"><span class="num">${a}</span><span class="den">${b}</span></span>`;
  // كسور بأقواس في البسط والمقام مثل (س+٣)/(ص+٣)
  out = out.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, (_, a, b) => frac(a, b));
  // كسور بأقواس في البسط فقط مثل (ص − ١)/٣ أو (س² + ١)/س
  out = out.replace(/\(([^()]+)\)\s*\/\s*([^\s،.؟؛()]+)/g, (_, a, b) => frac(a, b));
  // كسور بأقواس في المقام فقط
  out = out.replace(/([^\s،.؟؛()]+)\s*\/\s*\(([^()]+)\)/g, (_, a, b) => frac(a, b));
  // كسور بسيطة مثل ١/٢ أو −س/٣ أو ع/٢
  out = out.replace(/([−\-]?[٠-٩0-9أ-ي²³]+)\s*\/\s*([٠-٩0-9أ-ي²³]+)/g, (_, a, b) => frac(a, b));
  // الجذور التربيعية مثل √(١٦) أو √١٦
  out = out.replace(/√\(([^()]+)\)/g, '<span class="sqrt"><span>√</span><span class="rad-body">$1</span></span>');
  out = out.replace(/√([٠-٩0-9أ-ي²³]+)/g, '<span class="sqrt"><span>√</span><span class="rad-body">$1</span></span>');
  return out;
}

function formatQuestionHtml(text) {
  const m = text.match(/([\s\S]*?)قارن بين:?\s*\nالقيمة الأولى:\s*(.+)\nالقيمة الثانية:\s*(.+)/);
  if (!m) return `<div class="q-text">${formatMath(text)}</div>`;
  const intro = m[1].trim();
  return `${intro ? `<div class="q-text">${formatMath(intro)}</div>` : ''}
    <div class="cmp-grid">
      <div class="cmp-card"><small>القيمة الأولى</small><b>${formatMath(m[2].trim())}</b></div>
      <div class="cmp-card"><small>القيمة الثانية</small><b>${formatMath(m[3].trim())}</b></div>
    </div>`;
}

const ICONS = {
  dash: '<path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  study: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  exam: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/>',
  0: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  1: '<circle cx="9" cy="7" r="3"/><path d="M3 20c0-3 2.7-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.2 0 4 1.3 4 3.5"/>',
  2: '<polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5"/>',
  3: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M3 13l3-6 3 6H3z"/><path d="M15 13l3-6 3 6h-6z"/>',
  4: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  5: '<path d="M4 7h16"/><path d="M7 17L17 7"/><path d="M7 7l10 10"/>',
  6: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M8 10h2"/><path d="M14 10h2"/><path d="M8 14h2"/><path d="M14 14h2"/><path d="M8 18h8"/>',
  7: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3L8 21"/><path d="M16 3l-2 18"/>'
};
function svgIcon(name) {
  const p = ICONS[name] || ICONS.study;
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

// إدارة الوضع الليلي
function applyTheme(t) {
  theme = t;
  const root = document.documentElement;
  if (t === 'auto') {
    root.removeAttribute('data-theme');
    localStorage.removeItem('qdtheme');
  } else {
    root.setAttribute('data-theme', t);
    localStorage.setItem('qdtheme', t);
  }
}
function toggleTheme() {
  const isDark =
    theme === 'dark' ||
    (theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  applyTheme(isDark ? 'light' : 'dark');
  renderThemeBtns();
}
function themeLabel() {
  const isDark =
    theme === 'dark' ||
    (theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return isDark ? 'الوضع الفاتح' : 'الوضع الداكن';
}
function renderThemeBtns() {
  document.querySelectorAll('.theme-btn').forEach((b) => (b.textContent = themeLabel()));
}
applyTheme(theme);

// دمج الأسئلة الأساسية والمضافة
function allQuestions() {
  return [...BASE_QUESTIONS, ...mine];
}
function getQ(id) {
  return allQuestions().find((q) => q.id === id);
}
function bySkill(skillId) {
  return allQuestions().filter((q) => q.skill === skillId);
}
function wrongIds() {
  return allQuestions()
    .map((q) => q.id)
    .filter((id) => done[id] === 0);
}
function dueNow() {
  const d = today();
  return Object.keys(rev).filter((id) => getQ(id) && rev[id].due <= d);
}

// تتبع الإجابات والتكرار المتباعد
function track(id, ok) {
  const d = today();
  const r = rev[id];
  log[d] = log[d] || [];
  if (!log[d].includes(id)) log[d].push(id);
  if (!ok) {
    rev[id] = { s: 0, due: later(1) };
  } else if (r && r.due <= d) {
    if (++r.s > 2) delete rev[id];
    else r.due = later([1, 3, 7][r.s]);
  }
  put('qdrev', rev);
  put('qdlog', log);
}

function saveAnswer(id, ok) {
  track(id, ok);
  done[id] = ok ? 1 : 0;
  put('qd2', done);
  if (!ok) {
    mistakeCounts[id] = (mistakeCounts[id] || 0) + 1;
    put('qd_mcounts', mistakeCounts);
  }
  if (qStart) {
    const sec = Math.max(1, Math.min(600, Math.round((Date.now() - qStart) / 1000)));
    times[id] = sec;
    put('qdtime', times);
    qStart = 0;
  }
}

function getMistakeCategory(q) {
  if (!q) return 'الحساب والمسائل المتنوعة';
  if (
    (q.diagram && (q.diagram.type === 'triangle' || q.diagram.type === 'rect')) ||
    /مثلث|مربع|مستطيل|مساحة|محيط|زاوية|دائرة|مكعب/.test(q.q)
  ) {
    return 'الهندسة';
  }
  if (q.skill === 5 || /س²|س³|أس|جذر|معادلة/.test(q.q)) {
    return 'الجبر والأسس والمعادلات';
  }
  if (q.skill === 3) return 'المقارنات';
  if (q.skill === 2) return 'الأنماط';
  if ([0, 1, 4].includes(q.skill)) return 'الأعمار والعملات والوقت';
  return 'الحساب والمسائل المتنوعة';
}

function toggleAutoMistakes() {
  autoMistakes = !autoMistakes;
  localStorage.setItem('qd_auto_mistakes', autoMistakes ? '1' : '0');
  toast(autoMistakes ? 'تم تفعيل حل ٥ أسئلة من أخطائك عند دخول الموقع.' : 'تم إيقاف المراجعة التلقائية عند الدخول.');
}

// حساب سلسلة الأيام المتتالية (Streak)
function getStreak() {
  let streak = 0;
  let offset = (log[today()] || []).length > 0 ? 0 : 1;
  while (true) {
    const d = later(-offset);
    if ((log[d] || []).length > 0) {
      streak++;
      offset++;
    } else {
      break;
    }
  }
  return streak;
}

const PUB = [
  ['home', 'الرئيسية'],
  ['courses', 'الدورات'],
  ['try', 'جرّب مجانًا'],
  ['prices', 'الأسعار'],
  ['faq', 'الأسئلة الشائعة']
];
const APP_NAV = [
  ['dash', 'الرئيسية'],
  ['study', 'التدرّب'],
  ['exam', 'الاختبارات'],
  ['profile', 'ملفي']
];
let studyTab = 'skills';
let simChoice = 'short';

function show(html, pg) {
  if (inside) {
    const title = (APP_NAV.find(([f]) => f === tab) || [, 'الرئيسية'])[1];
    const streak = getStreak();
    $.innerHTML = `
      <div class="shell">
        <nav class="side">
          <div class="brand">
            <a href="#home"><h3>الزبده</h3></a>
            <small>تدريب القدرات الكمي</small>
          </div>
          ${APP_NAV.map(([f, n]) => `<button class="${f === tab ? 'on' : ''}" onclick="open_('${f}')">${svgIcon(f)}<span>${n}</span></button>`).join('')}
          <div class="side-foot">
            <button class="theme-btn" onclick="toggleTheme()">${themeLabel()}</button>
            <button onclick="location.hash='home'">الخروج للرئيسية</button>
          </div>
        </nav>
        <div class="app-main">
          <div class="app-topbar">
            <h2>${svgIcon(tab)}<span>${title}</span></h2>
            <div class="row">
              ${streak > 0 ? `<span class="badge easy">سلسلة ${ar(streak)} يوم</span>` : ''}
              <button class="theme-btn" onclick="toggleTheme()">${themeLabel()}</button>
            </div>
          </div>
          <div class="view fade-in">${html}</div>
        </div>
      </div>`;
  } else {
    $.innerHTML = `
      <header>
        <a class="logo" href="#home">الزبده</a>
        <div class="nav-links">
          ${PUB.map(([f, n]) => `<a class="${f === (pg || 'try') ? 'on' : ''}" href="#${f}">${n}</a>`).join('')}
        </div>
        <div class="header-actions">
          <a class="${pg === 'login' ? 'on' : ''}" href="#login">تسجيل الدخول</a>
          <button class="theme-btn" onclick="toggleTheme()">${themeLabel()}</button>
        </div>
      </header>
      ${html}
      <footer>
        ${[
          ['contact', 'تواصل معنا'],
          ['privacy', 'سياسة الخصوصية'],
          ['terms', 'الشروط'],
          ['refund', 'الاسترجاع']
        ]
          .map(([f, n]) => `<a href="#${f}">${n}</a>`)
          .join('')}
      </footer>`;
  }
  scrollTo(0, 0);
}

function stop() {
  clearInterval(timer);
  timer = null;
  end = 0;
  place = false;
  sure = false;
  confirmQuit = false;
  scratchOpen = false;
  scratchHistory = [];
  scratchImg = null;
  examCfg = null;
  qTimes = [];
  answerChanges = [];
}

// رسم الأشكال الهندسية والأنماط
function renderDiagram(d) {
  if (!d) return '';
  if (d.type === 'circle') {
    const a = d.data.split(' ');
    const first = 7;
    return `<svg class="diagram" viewBox="-105 -105 210 210" aria-label="نمط دائري">
      <g stroke="currentColor" fill="none" stroke-width="2">
        <circle r="100"/>
        <path d="M0-100V100M-100 0H100M-71-71L71 71M71-71L-71 71"/>
      </g>
      ${a
        .map((v, k) => {
          const t = (((k + first) % 8) * 45 - 67.5) * (Math.PI / 180);
          return `<text x="${70 * Math.cos(t)}" y="${70 * Math.sin(t) + 7}" text-anchor="middle" fill="currentColor" font-size="20">${v}</text>`;
        })
        .join('')}
    </svg>`;
  }
  if (d.type === 'triangle') {
    return `<svg class="diagram" viewBox="0 0 240 160" aria-label="مثلث">
      <polygon points="30,130 210,130 120,25" fill="none" stroke="currentColor" stroke-width="2.5"/>
      <line x1="120" y1="25" x2="120" y2="130" stroke="var(--pri)" stroke-width="2" stroke-dasharray="5,4"/>
      <text x="120" y="150" text-anchor="middle" fill="currentColor" font-size="14">${d.base || ''}</text>
      <text x="132" y="85" fill="var(--pri)" font-size="14">${d.height || ''}</text>
    </svg>`;
  }
  if (d.type === 'rect') {
    return `<svg class="diagram" viewBox="0 0 240 150" aria-label="مربع أو مستطيل">
      <rect x="45" y="25" width="150" height="90" fill="none" stroke="currentColor" stroke-width="2.5"/>
      <text x="120" y="136" text-anchor="middle" fill="currentColor" font-size="14">${d.w || ''}</text>
      <text x="20" y="75" text-anchor="middle" fill="currentColor" font-size="14">${d.h || ''}</text>
      ${d.label ? `<text x="120" y="75" text-anchor="middle" fill="var(--mute)" font-size="13">${d.label}</text>` : ''}
    </svg>`;
  }
  return '';
}

function skillsHtml() {
  return `<div class="list">
    ${SKILLS.map((sk) => {
      const q = bySkill(sk.id);
      const d = q.filter((x) => x.id in done);
      const g = d.filter((x) => done[x.id] === 1).length;
      return `<button onclick="train(${sk.id})">
        <span class="row">
          <b>${svgIcon(sk.id)}<span>${sk.name}</span></b>
          <small>${d.length ? `${ar(g)} صح من ${ar(d.length)} محلول` : `${ar(q.length)} أسئلة`}</small>
        </span>
        <div class="bar"><div style="width:${q.length ? (g / q.length) * 100 : 0}%"></div></div>
      </button>`;
    }).join('')}
  </div>`;
}

function planHtml() {
  const n = (log[today()] || []).length;
  const days = examDay ? Math.ceil((new Date(examDay) - new Date(today())) / DAY) : 0;
  const totalQ = allQuestions().length;
  const rest = Math.max(0, totalQ - Object.keys(done).length);
  const goal = days > 0 ? Math.max(1, Math.ceil((rest + n) / days)) : 10;
  const streak = getStreak();
  return `<div class="box">
    <div class="row">
      <h3>خطة اليوم</h3>
      ${streak > 0 ? `<span class="badge easy">سلسلة ${ar(streak)} يوم</span>` : ''}
    </div>
    <div>حللت ${ar(n)} من هدف ${ar(goal)}</div>
    <div class="bar"><div style="width:${Math.min(100, (n / goal) * 100)}%"></div></div>
    <div class="row" style="margin-top:8px">
      <small>مراجعة مستحقة: ${ar(dueNow().length)}</small>
      ${days > 0 ? `<small>باقي على اختبارك ${ar(days)} يوم</small>` : ''}
    </div>
    <label style="display:block;margin-top:8px">
      <small>ميعاد اختبارك</small>
      <input type="date" min="${later(1)}" value="${examDay}" onchange="examDay=this.value;put('qdexam',examDay);dash()">
    </label>
  </div>`;
}

function dash() {
  stop();
  const placed = !!localStorage.getItem('qdplace');
  const savedExam = load('qdexam_run', null);
  const hasSavedExam = savedExam && (savedExam.end > Date.now() || savedExam.end === 0 || savedExam.inBreak);
  const challengeDone = localStorage.getItem('qdchallenge_day') === today();
  const n = (log[today()] || []).length;
  const days = examDay ? Math.ceil((new Date(examDay) - new Date(today())) / DAY) : 0;
  const rest = Math.max(0, allQuestions().length - Object.keys(done).length);
  const goal = days > 0 ? Math.max(1, Math.ceil((rest + n) / days)) : 10;
  const leaksCount = getDailyLeaks().length;

  // حساب أضعف مجال للتركيز
  const wrongs = wrongIds();
  const catStats = {};
  const catIds = {};
  wrongs.forEach((id) => {
    const q = getQ(id);
    if (!q) return;
    const cat = getMistakeCategory(q);
    catStats[cat] = (catStats[cat] || 0) + 1;
    catIds[cat] = catIds[cat] || [];
    catIds[cat].push(id);
  });
  const topCat = Object.entries(catStats).sort((a, b) => b[1] - a[1])[0];

  show(`
    ${hasSavedExam ? `<div class="box hint row"><div><b>لديك اختبار غير مكتمل</b><br><small>يمكنك المتابعة من حيث توقفت.</small></div><button class="main" onclick="resumeExam()">استكمال الاختبار</button></div>` : ''}

    <div class="box">
      <div class="row">
        <div>
          <h3>مرحبًا${user && user.name ? '، ' + user.name : ''}</h3>
          <small>حللت اليوم ${ar(n)} من هدف ${ar(goal)} أسئلة</small>
        </div>
        ${days > 0 ? `<span class="badge medium">باقي على اختبارك ${ar(days)} يوم</span>` : ''}
      </div>
      <div class="bar" style="margin-top:10px"><div style="width:${Math.min(100, (n / goal) * 100)}%"></div></div>
    </div>

    <div class="cols">
      <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div>
          <h3>ابدأ المذاكرة</h3>
          <p style="margin:6px 0 0;color:var(--mute)">واصل تدريبك من آخر نقطة أو خذ تحدي ٥ دقائق.</p>
        </div>
        <div class="row">
          <button class="main" style="flex:1" onclick="resume()">${Object.keys(done).length ? 'كمّل تدريبك' : 'ابدأ التدريب'}</button>
          <button onclick="startExam('challenge')">${challengeDone ? 'تحدي اليوم ✓' : 'تحدي ٥ د'}</button>
        </div>
      </div>

      <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div>
          <div class="row">
            <h3>تسريبات اليوم</h3>
            <span class="badge easy">${ar(leaksCount)} أسئلة</span>
          </div>
          <p style="margin:6px 0 0;color:var(--mute)">أحدث الأسئلة والتجميعات المختارة لتدريب اليوم.</p>
        </div>
        <button onclick="start(getDailyLeaks())">ابدأ حل تسريبات اليوم</button>
      </div>
    </div>

    ${
      !placed
        ? `<div class="box row"><div><b>حدد مستواك في دقيقتين</b><br><small>سؤال من كل مهارة لنقترح عليك نقطة البداية الأنسب.</small></div><button onclick="placement()">ابدأ تحديد المستوى</button></div>`
        : topCat
        ? `<div class="box hint row"><div><b>ركّز هنا: ${topCat[0]}</b><br><small>هذا أكثر مجال فيه أخطاء مسجلة لديك (${ar(topCat[1])} أسئلة).</small></div><button class="main" onclick="start(${JSON.stringify(catIds[topCat[0]]).replace(/"/g, "'")})">تدرّب عليها الآن</button></div>`
        : `<div class="box row"><div><b>استمر في التقدم</b><br><small>تصفح المهارات الثمانية واختر ما يناسبك.</small></div><button onclick="open_('study')">تصفح المهارات</button></div>`
    }
  `);
}

function study(sub) {
  stop();
  if (sub) studyTab = sub;
  const wrongs = wrongIds();
  const due = dueNow();
  const validFlags = flags.filter((id) => getQ(id));

  let bodyHtml = '';
  if (studyTab === 'skills') {
    bodyHtml = `
      <div class="row">
        <h3>المهارات (${ar(SKILLS.length)})</h3>
        <div class="filters">
          ${[
            ['all', 'الكل'],
            ['unsolved', 'غير المحلول'],
            ['easy', 'سهل'],
            ['medium', 'متوسط'],
            ['hard', 'صعب']
          ]
            .map(([k, label]) => `<button class="chip ${trainFilter === k ? 'on' : ''}" onclick="trainFilter='${k}';study('skills')">${label}</button>`)
            .join('')}
        </div>
      </div>
      ${skillsHtml()}
    `;
  } else if (studyTab === 'leaks') {
    const ids = getDailyLeaks();
    const qs = ids.map((id) => getQ(id)).filter(Boolean);
    bodyHtml = `
      <div class="box">
        <div class="row">
          <h3>تسريبات اليوم</h3>
          <span class="badge easy">تحديث ${today()}</span>
        </div>
        <p style="margin:8px 0;color:var(--mute)">أحدث الأسئلة اليومية المختارة للتدريب السريع (${ar(qs.length)} أسئلة).</p>
        <div class="dash-actions">
          <button class="main" onclick="start(getDailyLeaks())">ابدأ حل تسريبات اليوم</button>
        </div>
      </div>
      <div class="list">
        ${qs
          .map(
            (q, n) => `<button onclick="start(['${q.id}'])">
            <span class="row">
              <b>س${ar(n + 1)}: ${q.q.split('\n')[0]}</b>
              <small>${getMistakeCategory(q)}</small>
            </span>
          </button>`
          )
          .join('')}
      </div>
    `;
  } else {
    const catStats = {};
    const catIds = {};
    wrongs.forEach((id) => {
      const q = getQ(id);
      if (!q) return;
      const cat = getMistakeCategory(q);
      catStats[cat] = (catStats[cat] || 0) + 1;
      catIds[cat] = catIds[cat] || [];
      catIds[cat].push(id);
    });
    const sortedCats = Object.entries(catStats).sort((a, b) => b[1] - a[1]);
    const totalWrong = wrongs.length || 1;
    const topCat = sortedCats[0];

    bodyHtml = `
      <div class="box">
        <div class="row">
          <h3>أخطائي (${ar(wrongs.length)})</h3>
          <small>مستحق اليوم: ${ar(due.length)}</small>
        </div>
        <small>أي سؤال تجيب عنه خطأ يُسجّل هنا تلقائيًا للمراجعة المتباعدة (١، ٣، ٧ أيام).</small>
        <div class="dash-actions" style="margin-top:12px">
          ${due.length ? `<button class="main" onclick="start(dueNow())">راجع المستحق اليوم (${ar(due.length)})</button>` : ''}
          ${wrongs.length ? `<button class="${due.length ? '' : 'main'}" onclick="start(wrongIds())">راجع كل الأخطاء (${ar(wrongs.length)})</button>` : ''}
          ${wrongs.length ? `<button onclick="startRandomMistakes(5)">حل ٥ عشوائية</button>` : ''}
        </div>
        ${wrongs.length ? '' : '<div style="margin-top:8px"><small>لا توجد أخطاء مسجلة حاليًا.</small></div>'}
      </div>

      ${
        sortedCats.length
          ? `<div class="box">
          <h3>إحصائية الأخطاء حسب التصنيف</h3>
          ${topCat ? `<div class="box hint" style="margin:10px 0;padding:12px">تحتاج التركيز أكثر على: <b>${topCat[0]}</b> (${ar(topCat[1])} أخطاء — ${ar(Math.round((topCat[1] / totalWrong) * 100))}٪)</div>` : ''}
          <div class="list">
            ${sortedCats
              .map(
                ([cat, count]) => `<button onclick="start(${JSON.stringify(catIds[cat]).replace(/"/g, "'")})">
                <span class="row">
                  <b>${cat}</b>
                  <small>${ar(count)} أخطاء (${ar(Math.round((count / totalWrong) * 100))}٪) · اضغط للتدريب</small>
                </span>
                <div class="bar"><div style="width:${Math.round((count / totalWrong) * 100)}%"></div></div>
              </button>`
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      ${
        validFlags.length
          ? `<div class="box">
          <div class="row">
            <h3>الأسئلة المميزة (${ar(validFlags.length)})</h3>
            <button onclick="start(flags.filter(id=>getQ(id)))">حل المميزة</button>
          </div>
        </div>`
          : ''
      }
    `;
  }

  show(`
    <div class="seg-tabs">
      <button class="${studyTab === 'skills' ? 'on' : ''}" onclick="study('skills')">المهارات</button>
      <button class="${studyTab === 'leaks' ? 'on' : ''}" onclick="study('leaks')">تسريبات اليوم</button>
      <button class="${studyTab === 'mistakes' ? 'on' : ''}" onclick="study('mistakes')">أخطائي والمميزة</button>
    </div>
    ${bodyHtml}
  `);
}

function resume() {
  const last = localStorage.getItem('qdlast');
  if (last !== null && last !== '' && bySkill(+last).some((q) => !(q.id in done))) {
    train(+last);
  } else {
    train();
  }
}

function start(idList) {
  const valid = idList.filter((id) => getQ(id));
  if (!valid.length) {
    toast('لا توجد أسئلة مطابقة لهذا الاختيار.');
    return;
  }
  list = valid;
  idx = 0;
  picks = [];
  elims = [];
  qTimes = [];
  scratchHistory = [];
  scratchImg = null;
  step = 0;
  qStart = Date.now();
  ask();
}

function train(skillId) {
  stop();
  localStorage.setItem('qdlast', skillId === undefined ? '' : String(skillId));
  let pool = skillId === undefined ? allQuestions() : bySkill(skillId);
  if (trainFilter === 'unsolved') pool = pool.filter((q) => !(q.id in done));
  else if (['easy', 'medium', 'hard'].includes(trainFilter)) pool = pool.filter((q) => q.diff === trainFilter);
  if (!pool.length) {
    toast('لا توجد أسئلة في هذا التصنيف حاليًا.');
    return inside ? dash() : route();
  }
  const ids = pool.map((q) => q.id);
  const firstUnsolved = ids.findIndex((id) => !(id in done));
  start(firstUnsolved > 0 ? ids.slice(firstUnsolved).concat(ids.slice(0, firstUnsolved)) : ids);
}

function startRandomMistakes(count) {
  const wrongs = [...wrongIds()];
  if (!wrongs.length) return toast('لا توجد أخطاء مسجلة حاليًا.');
  for (let a = wrongs.length - 1; a > 0; a--) {
    const b = (Math.random() * (a + 1)) | 0;
    [wrongs[a], wrongs[b]] = [wrongs[b], wrongs[a]];
  }
  start(wrongs.slice(0, Math.min(count, wrongs.length)));
}

function recordQTime() {
  if (!qStart) return;
  const sec = Math.round((Date.now() - qStart) / 1000);
  if (sec > 0) qTimes[idx] = (qTimes[idx] || 0) + sec;
  qStart = Date.now();
}

function saveExamState(inBreak) {
  if (!examCfg) return;
  put('qdexam_run', {
    list,
    picks,
    elims,
    qTimes,
    idx,
    end,
    examCfg,
    inBreak: Boolean(inBreak)
  });
}

function shufflePool() {
  const pool = allQuestions().map((q) => q.id);
  for (let a = pool.length - 1; a > 0; a--) {
    const b = (Math.random() * (a + 1)) | 0;
    [pool[a], pool[b]] = [pool[b], pool[a]];
  }
  return pool;
}

function buildExamPool(count) {
  const out = [];
  while (out.length < count) {
    out.push(...shufflePool());
  }
  return out.slice(0, count);
}

function startExam(mode, customIds, customMinutes) {
  stop();
  const pool = customIds ? [...customIds] : shufflePool();
  if (!pool.length) {
    toast('لا توجد أسئلة مطابقة لاختياراتك.');
    return;
  }
  if (mode === 'sim90') {
    examCfg = { mode: 'sim90', label: 'اختبار محاكي (٩٠ سؤال)', section: 1, totalSections: 1, sectionMinutes: 90, sectionHistory: [] };
    list = buildExamPool(90);
    end = Date.now() + 90 * 60000;
  } else if (mode === 'sim100') {
    examCfg = { mode: 'sim100', label: 'اختبار محاكي (١٠٠ سؤال)', section: 1, totalSections: 1, sectionMinutes: 100, sectionHistory: [] };
    list = buildExamPool(100);
    end = Date.now() + 100 * 60000;
  } else if (mode === 'full') {
    const secSize = Math.min(15, Math.floor(pool.length / 3) || 15);
    const fullPool = pool.slice(0, secSize * 3);
    examCfg = {
      mode: 'full',
      label: 'اختبار قياس كامل',
      section: 1,
      totalSections: 3,
      sectionMinutes: 18,
      sectionSize: secSize,
      fullPool,
      sectionHistory: []
    };
    list = fullPool.slice(0, secSize);
    end = Date.now() + 18 * 60000;
  } else if (mode === 'challenge') {
    examCfg = { mode: 'challenge', label: 'تحدي ٥ دقائق', section: 1, totalSections: 1, sectionMinutes: 5, sectionHistory: [] };
    list = pool.slice(0, Math.min(5, pool.length));
    end = Date.now() + 5 * 60000;
  } else if (mode === 'custom') {
    const mins = customMinutes || 0;
    examCfg = { mode: 'custom', label: 'اختبار مخصّص', section: 1, totalSections: 1, sectionMinutes: mins, sectionHistory: [] };
    list = pool;
    end = mins > 0 ? Date.now() + mins * 60000 : 0;
  } else if (mode === 'retry') {
    const mins = Math.max(2, pool.length);
    examCfg = { mode: 'retry', label: 'إعادة الأخطاء والبطيئة', section: 1, totalSections: 1, sectionMinutes: mins, sectionHistory: [] };
    list = pool;
    end = Date.now() + mins * 60000;
  } else {
    examCfg = { mode: 'short', label: 'اختبار محاكي قصير', section: 1, totalSections: 1, sectionMinutes: 25, sectionHistory: [] };
    list = pool.slice(0, Math.min(20, pool.length));
    end = Date.now() + 25 * 60000;
  }
  timer = setInterval(tick, 1000);
  idx = 0;
  picks = [];
  elims = [];
  qTimes = [];
  answerChanges = [];
  step = 0;
  qStart = Date.now();
  saveExamState(false);
  ask();
}

function exam() {
  startExam('short');
}

function resumeExam() {
  const saved = load('qdexam_run', null);
  if (!saved) return exam();
  stop();
  examCfg = saved.examCfg || { mode: 'short', section: 1, totalSections: 1, sectionMinutes: 25, sectionHistory: [] };
  if (saved.inBreak) {
    return showSectionBreak();
  }
  if (saved.end > 0 && saved.end <= Date.now()) {
    localStorage.removeItem('qdexam_run');
    return exam();
  }
  list = saved.list;
  picks = saved.picks || [];
  elims = saved.elims || [];
  qTimes = saved.qTimes || [];
  idx = saved.idx || 0;
  end = saved.end;
  timer = setInterval(tick, 1000);
  qStart = Date.now();
  ask();
}

function showSectionBreak() {
  clearInterval(timer);
  timer = null;
  end = 0;
  saveExamState(true);
  show(`<div class="box narrow">
    <h3>استراحة بين الأقسام</h3>
    <div>أنهيت القسم ${ar(examCfg.section)} من ${ar(examCfg.totalSections)} بنجاح.</div>
    <small>في اختبار قياس الحقيقي لا يمكنك العودة للقسم السابق بعد تسليمه. خذ نفسًا عميقًا ثم ابدأ القسم التالي.</small>
    <button class="main" onclick="startNextSection()">ابدأ القسم ${ar(examCfg.section + 1)} من ${ar(examCfg.totalSections)}</button>
    <button onclick="quit()">خروج وحفظ التقدم</button>
  </div>`);
}

function startNextSection() {
  if (!examCfg) return exam();
  examCfg.section += 1;
  const startAt = (examCfg.section - 1) * examCfg.sectionSize;
  list = examCfg.fullPool.slice(startAt, startAt + examCfg.sectionSize);
  idx = 0;
  picks = [];
  elims = [];
  qTimes = [];
  step = 0;
  end = Date.now() + examCfg.sectionMinutes * 60000;
  timer = setInterval(tick, 1000);
  qStart = Date.now();
  saveExamState(false);
  ask();
}

function leftSec() {
  return Math.max(0, Math.round((end - Date.now()) / 1000));
}
function leftStr() {
  const t = leftSec();
  return ar((t / 60) | 0) + ':' + (t % 60 < 10 ? '٠' : '') + ar(t % 60);
}
function currentQElapsed() {
  return (qTimes[idx] || 0) + (qStart ? Math.round((Date.now() - qStart) / 1000) : 0);
}
function tick() {
  if (end > 0 && Date.now() >= end) return handleSectionOrReport();
  const e = document.getElementById('t');
  if (e && end > 0) {
    e.textContent = leftStr();
    e.className = leftSec() <= 300 ? 'timer-warn' : '';
  }
  const qt = document.getElementById('qt');
  const qEl = currentQElapsed();
  if (qt) qt.textContent = ar(qEl) + ' ث';
  const nudge = document.getElementById('qnudge');
  if (nudge) nudge.style.display = examCfg && qEl >= 75 ? 'flex' : 'none';
}

function renderOpts(q, p, reveal, clickable, elimArr) {
  const eliminated = elimArr || [];
  return q.opts
    .map((x, n) => {
      const m = reveal ? (n === q.ans ? 'ok' : n === p ? 'no' : '') : n === p ? 'sel' : '';
      const isElim = !reveal && eliminated.includes(n);
      const optBtn = `<button class="opt ${m} ${isElim ? 'elim' : ''}" ${clickable ? `onclick="choose(${n})"` : 'disabled'}>
        <b>${LETTERS[n]}</b>
        <span>${formatMath(x)}</span>
        ${m === 'ok' ? ' ✓' : m === 'no' ? ' ✗' : ''}
      </button>`;
      if (!clickable) return optBtn;
      return `<div class="opt-wrap">
        ${optBtn}
        <button class="elim-btn ${isElim ? 'on' : ''}" title="استبعاد هذا الاختيار" onclick="toggleElim(${n})">✕</button>
      </div>`;
    })
    .join('');
}

function toggleElim(n) {
  if (scratchOpen) saveScratchSnapshot();
  elims[idx] = elims[idx] || [];
  if (elims[idx].includes(n)) elims[idx] = elims[idx].filter((x) => x !== n);
  else elims[idx].push(n);
  if (end) saveExamState();
  ask();
}

function ask() {
  const id = list[idx];
  const q = getQ(id);
  if (!q) return quit();
  const sk = SKILLS[q.skill] || SKILLS[0];
  const p = picks[idx];
  const answered = p !== undefined;
  const quiet = Boolean(end || place || examCfg);
  const reveal = !quiet && answered;
  const leftCount = list.filter((_, n) => picks[n] === undefined).length;
  const warnClass = end && leftSec() <= 300 ? 'timer-warn' : '';
  const qEl = currentQElapsed();

  const pct = Math.round(((idx + 1) / list.length) * 100);
  $.innerHTML = `<div class="narrow q-page fade-in">
    <div class="top-progress"><div style="width:${pct}%"></div></div>
    <div class="q-topbar">
      <button onclick="requestQuit()">خروج</button>
      <div class="q-meta">
        <small>${examCfg && examCfg.totalSections > 1 ? `القسم ${ar(examCfg.section)}/${ar(examCfg.totalSections)} · ` : ''}${sk.name}</small>
        <span class="badge ${q.diff}">${DIFF_LABEL[q.diff] || 'متوسط'}</span>
        ${examCfg ? `<small id="qt" class="badge">${ar(qEl)} ث</small>` : ''}
      </div>
      ${end ? `<b id="t" class="${warnClass}">${leftStr()}</b>` : `<small>${ar(idx + 1)} من ${ar(list.length)}</small>`}
    </div>
    ${examCfg ? `<div id="qnudge" class="q-nudge" style="display:${qEl >= 75 ? 'flex' : 'none'}"><span>تجاوزت ٧٥ ثانية في هذا السؤال — يُفضّل تمييزه والانتقال للتالي</span><button style="min-height:30px;padding:2px 10px;font-size:12px" onclick="flag('${q.id}')">تمييز</button></div>` : ''}
    ${confirmQuit ? `<div class="box hint row fade-in"><span>هل تريد الخروج من الاختبار؟</span><div class="row"><button class="main" onclick="quit()">نعم، اخرج</button><button onclick="confirmQuit=false;ask()">إلغاء</button></div></div>` : ''}
    <div class="box">
      <div class="row" style="margin-bottom:6px">
        <small>نص السؤال</small>
        <div class="font-ctrl">
          <button title="تصغير الخط" onclick="setFontScale(-0.1)">أ-</button>
          <button title="حجم افتراضي" onclick="setFontScale(0)">عادي</button>
          <button title="تكبير الخط" onclick="setFontScale(0.1)">أ+</button>
        </div>
      </div>
      ${formatQuestionHtml(q.q)}
    </div>
    ${renderDiagram(q.diagram)}
    ${renderOpts(q, p, reveal, quiet || !answered, elims[idx])}
    <div class="q-tools">
      ${quiet || answered ? '' : `<button onclick="help()">${step ? 'اعرض الحل' : 'أريد تلميحًا'}</button>`}
      ${quiet && answered ? `<button onclick="clearPick()">إلغاء الاختيار</button>` : ''}
      <button class="${scratchOpen ? 'on' : ''}" onclick="toggleScratch()">${scratchOpen ? 'إخفاء المسودة' : 'مسودة حل'}</button>
      <button class="${flags.includes(q.id) ? 'on' : ''}" onclick="flag('${q.id}')">${flags.includes(q.id) ? 'تم تمييز السؤال' : 'تمييز السؤال'}</button>
    </div>
    ${!quiet && step && !reveal ? `<div class="box hint fade-in"><b>تلميح:</b> ${sk.tip}</div>` : ''}
    ${reveal ? `<div class="box hint fade-in"><b>${p === q.ans ? 'إجابة صحيحة' : p < 0 ? 'هذا هو الحل' : 'إجابة خاطئة'}</b><br>الحل: ${formatMath(q.exp)}</div>` : ''}
    ${scratchOpen ? `<div class="scratch-wrap fade-in">
      <div class="scratch-tools">
        <div class="scratch-group">
          <button class="${scratchTool === 'pen' ? 'on' : ''}" onclick="setScratchTool('pen')">قلم</button>
          <button class="${scratchTool === 'eraser' ? 'on' : ''}" onclick="setScratchTool('eraser')">ممحاة</button>
          <button onclick="undoScratch()" ${scratchHistory.length ? '' : 'disabled'}>تراجع</button>
          <button onclick="clearScratch()">مسح</button>
        </div>
        <div class="scratch-group">
          <button class="color-dot ${scratchColor === 'ink' ? 'on' : ''}" style="background:var(--ink)" title="لون افتراضي" onclick="setScratchColor('ink')"></button>
          <button class="color-dot ${scratchColor === '#C27400' ? 'on' : ''}" style="background:#C27400" title="ذهبي" onclick="setScratchColor('#C27400')"></button>
          <button class="color-dot ${scratchColor === '#B83227' ? 'on' : ''}" style="background:#B83227" title="أحمر" onclick="setScratchColor('#B83227')"></button>
          <button class="${scratchSize === 2 ? 'on' : ''}" onclick="setScratchSize(2)">رفيع</button>
          <button class="${scratchSize === 4 ? 'on' : ''}" onclick="setScratchSize(4)">وسط</button>
          <button class="${scratchSize === 7 ? 'on' : ''}" onclick="setScratchSize(7)">عريض</button>
        </div>
      </div>
      <canvas id="pad" class="scratch-pad"></canvas>
    </div>` : ''}
    <div class="q-nav">
      <button onclick="go(${idx - 1})" ${idx ? '' : 'disabled'}>السابق</button>
      <button class="main" onclick="go(${idx + 1})" ${idx + 1 < list.length ? '' : 'disabled'}>التالي</button>
    </div>
    <details class="box" style="padding:12px" ${list.length <= 10 || qmapOpen ? 'open' : ''} ontoggle="qmapOpen=this.open">
      <summary style="cursor:pointer;font-size:14px;color:var(--mute)">خريطة الأسئلة (${ar(list.length)})</summary>
      <div class="qmap" style="margin-top:10px">
        ${list
          .map((qid, n) => {
            const item = getQ(qid);
            const cls = [
              n === idx ? 'cur' : '',
              flags.includes(qid) ? 'f' : '',
              picks[n] === undefined ? '' : quiet ? 'a' : picks[n] === item.ans ? 'g' : 'r'
            ].join(' ');
            return `<button aria-label="سؤال ${ar(n + 1)}" class="${cls}" onclick="go(${n})">${ar(n + 1)}</button>`;
          })
          .join('')}
      </div>
    </details>
    <button class="q-submit" onclick="finish()">${sure ? `باقي ${ar(leftCount)} بدون إجابة. اضغط مرة أخرى للتسليم` : end || place ? 'تسليم الاختبار' : 'إنهاء وعرض النتيجة'}</button>
  </div>`;

  if (scratchOpen) initScratch();
}

function toggleScratch() {
  saveScratchSnapshot();
  scratchOpen = !scratchOpen;
  ask();
}
function saveScratchSnapshot() {
  const c = document.getElementById('pad');
  if (c) scratchImg = c.toDataURL();
}
function setScratchTool(t) {
  saveScratchSnapshot();
  scratchTool = t;
  ask();
}
function setScratchColor(col) {
  saveScratchSnapshot();
  scratchTool = 'pen';
  scratchColor = col;
  ask();
}
function setScratchSize(sz) {
  saveScratchSnapshot();
  scratchSize = sz;
  ask();
}
function undoScratch() {
  if (!scratchHistory.length) return;
  scratchImg = scratchHistory.pop();
  ask();
}
function initScratch() {
  const c = document.getElementById('pad');
  if (!c) return;
  const rect = c.getBoundingClientRect();
  c.width = rect.width || 560;
  c.height = 230;
  const ctx = c.getContext('2d');
  if (scratchImg) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0);
    img.src = scratchImg;
  }
  const resolveColor = () =>
    scratchColor === 'ink'
      ? getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#261C12'
      : scratchColor;

  let drawing = false;
  const pos = (e) => {
    const r = c.getBoundingClientRect();
    const pt = e.touches ? e.touches[0] : e;
    return [pt.clientX - r.left, pt.clientY - r.top];
  };
  const down = (e) => {
    e.preventDefault();
    scratchHistory.push(c.toDataURL());
    if (scratchHistory.length > 20) scratchHistory.shift();
    drawing = true;
    ctx.globalCompositeOperation = scratchTool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.lineWidth = scratchTool === 'eraser' ? scratchSize * 4 : scratchSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = resolveColor();
    ctx.beginPath();
    ctx.moveTo(...pos(e));
  };
  const move = (e) => {
    if (!drawing) return;
    e.preventDefault();
    ctx.lineTo(...pos(e));
    ctx.stroke();
  };
  const up = () => {
    if (!drawing) return;
    drawing = false;
    scratchImg = c.toDataURL();
  };
  c.addEventListener('mousedown', down);
  c.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  c.addEventListener('touchstart', down, { passive: false });
  c.addEventListener('touchmove', move, { passive: false });
  c.addEventListener('touchend', up);
}
function clearScratch() {
  const c = document.getElementById('pad');
  if (c) {
    scratchHistory.push(c.toDataURL());
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    scratchImg = null;
  }
}

function go(n) {
  if (n < 0 || n >= list.length) return;
  recordQTime();
  idx = n;
  step = 0;
  sure = false;
  confirmQuit = false;
  scratchHistory = [];
  scratchImg = null;
  if (end) saveExamState(false);
  ask();
  scrollTo(0, 0);
}

function requestQuit() {
  if (end > 0 && !confirmQuit) {
    confirmQuit = true;
    ask();
    return;
  }
  quit();
}

function clearPick() {
  if (scratchOpen) saveScratchSnapshot();
  picks[idx] = undefined;
  if (examCfg) saveExamState(false);
  ask();
}

function choose(n) {
  const quiet = Boolean(end || place || examCfg);
  if (!quiet && picks[idx] !== undefined) return;
  if (scratchOpen) saveScratchSnapshot();
  if (examCfg && picks[idx] !== undefined && picks[idx] !== n) {
    answerChanges.push({ id: list[idx], from: picks[idx], to: n });
  }
  picks[idx] = n;
  sure = false;
  if (!quiet) {
    recordQTime();
    const q = getQ(list[idx]);
    if (qTimes[idx]) {
      times[q.id] = qTimes[idx];
      put('qdtime', times);
    }
    saveAnswer(q.id, n === q.ans);
  } else if (examCfg) {
    saveExamState(false);
  }
  ask();
}

function help() {
  if (step) choose(-1);
  else {
    step = 1;
    ask();
  }
}

function flag(id) {
  flags = flags.includes(id) ? flags.filter((x) => x !== id) : [...flags, id];
  put('qdflag', flags);
  ask();
}

function finish() {
  if (examCfg) {
    recordQTime();
    return showReviewScreen();
  }
  if (!sure && list.some((_, n) => picks[n] === undefined)) {
    sure = true;
    ask();
  } else {
    handleSectionOrReport();
  }
}

function showReviewScreen() {
  const unansCount = list.filter((_, n) => picks[n] === undefined).length;
  const flagCount = list.filter((id) => flags.includes(id)).length;
  const items = list
    .map((id, n) => ({ id, n, answered: picks[n] !== undefined, flagged: flags.includes(id) }))
    .filter((x) => {
      if (reviewFilter === 'unans') return !x.answered;
      if (reviewFilter === 'flagged') return x.flagged;
      return true;
    });

  $.innerHTML = `<div class="narrow fade-in">
    <div class="q-topbar">
      <button onclick="ask()">العودة للأسئلة</button>
      <div class="q-meta"><b>مراجعة قبل التسليم</b></div>
      ${end ? `<b id="t" class="${leftSec() <= 300 ? 'timer-warn' : ''}">${leftStr()}</b>` : `<small>${ar(list.length)} أسئلة</small>`}
    </div>
    <div class="stats-grid">
      <div class="stat-card"><b>${ar(list.length - unansCount)}</b><small>تمت الإجابة</small></div>
      <div class="stat-card"><b>${ar(unansCount)}</b><small>لم يتم حله</small></div>
      <div class="stat-card"><b>${ar(flagCount)}</b><small>مميز للمراجعة</small></div>
    </div>
    <div class="filters">
      <button class="chip ${reviewFilter === 'all' ? 'on' : ''}" onclick="reviewFilter='all';showReviewScreen()">الكل (${ar(list.length)})</button>
      <button class="chip ${reviewFilter === 'unans' ? 'on' : ''}" onclick="reviewFilter='unans';showReviewScreen()">لم يتم حله (${ar(unansCount)})</button>
      <button class="chip ${reviewFilter === 'flagged' ? 'on' : ''}" onclick="reviewFilter='flagged';showReviewScreen()">المميز (${ar(flagCount)})</button>
    </div>
    <div class="review-grid">
      ${
        items.length
          ? items
              .map(
                (x) => `<button class="review-item ${x.answered ? '' : 'unans'} ${x.flagged ? 'flagged' : ''}" onclick="go(${x.n})">
              <b>سؤال ${ar(x.n + 1)}</b>
              <small>${x.answered ? 'تم الحل' : 'بدون إجابة'}</small>
            </button>`
              )
              .join('')
          : '<small>لا توجد أسئلة في هذا التصنيف.</small>'
      }
    </div>
    <button class="main q-submit" onclick="handleSectionOrReport()">${examCfg && examCfg.mode === 'full' && examCfg.section < examCfg.totalSections ? 'تسليم هذا القسم والانتقال للتالي' : 'تأكيد التسليم النهائي'}</button>
  </div>`;
}

function handleSectionOrReport() {
  recordQTime();
  if (examCfg && examCfg.mode === 'full' && examCfg.section < examCfg.totalSections) {
    examCfg.sectionHistory.push({
      section: examCfg.section,
      list: [...list],
      picks: [...picks],
      qTimes: [...qTimes]
    });
    return showSectionBreak();
  }
  report();
}

function quit() {
  stop();
  if (inside) open_('dash');
  else location.hash = 'home';
}

function placement() {
  stop();
  place = true;
  const firstPerSkill = SKILLS.map((sk) => (bySkill(sk.id)[0] || {}).id).filter(Boolean);
  start(firstPerSkill);
}

function report() {
  recordQTime();
  const exam_ = Boolean(end || examCfg);
  const pl = place;
  const cfg = examCfg;
  const fc = friendChallenge;
  friendChallenge = null;
  const changes = [...answerChanges];
  const currentSec = {
    section: cfg ? cfg.section : 1,
    list: [...list],
    picks: [...picks],
    qTimes: [...qTimes]
  };
  const allSections = cfg && cfg.sectionHistory ? [...cfg.sectionHistory, currentSec] : [currentSec];

  stop();
  if (exam_) {
    localStorage.removeItem('qdexam_run');
    if (cfg && cfg.mode === 'challenge') {
      localStorage.setItem('qdchallenge_day', today());
    }
  }

  const res = [];
  allSections.forEach((sec) => {
    sec.list.forEach((id, n) => {
      const q = getQ(id);
      if (!q) return;
      const p = sec.picks[n];
      const ok = p === q.ans;
      const s = sec.qTimes[n] || 0;
      res.push({ q, p, ok, sec: s, sectionNum: sec.section });
    });
  });

  if (exam_ || pl) {
    res.forEach((r) => {
      saveAnswer(r.q.id, r.ok);
      if (r.sec > 0) {
        times[r.q.id] = r.sec;
      }
    });
    put('qdtime', times);
    if (pl) localStorage.setItem('qdplace', '1');
  }

  const totalOk = res.filter((r) => r.ok).length;
  const fastOk = res.filter((r) => r.ok && r.sec > 0 && r.sec <= 60).length;
  const slowOk = res.filter((r) => r.ok && r.sec > 60).length;
  const wrongCount = res.filter((r) => !r.ok).length;
  const timedRes = res.filter((r) => r.sec > 0);
  const avgSec = timedRes.length ? Math.round(timedRes.reduce((a, b) => a + b.sec, 0) / timedRes.length) : 0;

  const weakSkills = [...new Set(res.filter((r) => !r.ok).map((r) => SKILLS[r.q.skill].name))];
  const firstWrong = res.find((r) => !r.ok);
  const resIds = res.map((r) => r.q.id);
  const retryIds = res.filter((r) => !r.ok || r.sec > 60).map((r) => r.q.id);

  if (exam_ && res.length) {
    examHistory.unshift({
      date: today(),
      label: (cfg && cfg.label) || 'اختبار محاكي',
      score: totalOk,
      total: res.length,
      pct: Math.round((totalOk / res.length) * 100),
      avgSec
    });
    examHistory = examHistory.slice(0, 20);
    put('qdhistory', examHistory);
  }

  // تحليل تغيير الإجابة
  let chRightToWrong = 0;
  let chWrongToRight = 0;
  changes.forEach((c) => {
    const q = getQ(c.id);
    if (!q) return;
    if (c.from === q.ans && c.to !== q.ans) chRightToWrong++;
    else if (c.from !== q.ans && c.to === q.ans) chWrongToRight++;
  });

  show(`<div class="narrow">
    <div class="hero">
      <h1>${ar(totalOk)} من ${ar(res.length)}</h1>
      ${weakSkills.length ? 'تحتاج مراجعة: ' + weakSkills.join('، ') : 'كل إجاباتك صحيحة!'}
    </div>

    ${fc ? `<div class="box hint">
      <h3>مقارنة التحدي مع ${fc.name}</h3>
      <div class="stats-grid" style="margin-top:10px">
        <div class="stat-card"><b>${ar(totalOk)} / ${ar(res.length)}</b><small>نتيجتك (${avgSec ? ar(avgSec) + ' ث/س' : '—'})</small></div>
        <div class="stat-card"><b>${ar(fc.score)} / ${ar(fc.total)}</b><small>نتيجة ${fc.name} (${fc.avgSec ? ar(fc.avgSec) + ' ث/س' : '—'})</small></div>
      </div>
    </div>` : ''}

    <div class="box">
      <h3>تحليل الوقت مقابل الدقة</h3>
      <div class="stats-grid" style="margin-top:10px">
        <div class="stat-card"><b>${ar(fastOk)}</b><small>صحيح وسريع (≤ ٦٠ ث)</small></div>
        <div class="stat-card"><b>${ar(slowOk)}</b><small>صحيح لكن بطيء (&gt; ٦٠ ث)</small></div>
        <div class="stat-card"><b>${ar(wrongCount)}</b><small>إجابات خاطئة</small></div>
        <div class="stat-card"><b>${avgSec ? ar(avgSec) + ' ث' : '—'}</b><small>متوسط وقت السؤال</small></div>
      </div>
      ${slowOk > 0 ? `<small style="display:block;margin-top:10px">لديك ${ar(slowOk)} أسئلة أجبتها بشكل صحيح لكنها استغرقت أكثر من دقيقة؛ تدرب على تسريع الحل فيها.</small>` : ''}
    </div>

    ${changes.length ? `<div class="box">
      <h3>مؤشر تغيير الإجابة</h3>
      <div>قمت بتغيير إجابتك ${ar(changes.length)} مرات أثناء الاختبار:</div>
      <div class="row" style="margin-top:8px">
        <span class="badge easy">من خطأ إلى صح: ${ar(chWrongToRight)}</span>
        <span class="badge hard">من صح إلى خطأ: ${ar(chRightToWrong)}</span>
      </div>
    </div>` : ''}

    ${retryIds.length && inside ? `<button class="main" onclick="startExam('retry', ${JSON.stringify(retryIds).replace(/"/g, "'")})">إعادة اختبار الأخطاء والبطيئة (${ar(retryIds.length)})</button>` : ''}
    ${exam_ && resIds.length <= 30 ? `<button onclick="copyChallengeLink(${JSON.stringify(resIds).replace(/"/g, "'")}, ${totalOk}, ${res.length}, ${avgSec})">تحدي صديق (نسخ رابط التحدي)</button>` : ''}

    ${allSections.length > 1 ? `<div class="box"><h3>نتيجة الأقسام</h3><div class="cols" style="margin-top:8px">${allSections.map((s) => {
      const sOk = s.list.filter((id, n) => s.picks[n] === (getQ(id) || {}).ans).length;
      return `<div class="stat-card"><b>${ar(sOk)}/${ar(s.list.length)}</b><small>القسم ${ar(s.section)}</small></div>`;
    }).join('')}</div></div>` : ''}

    ${pl && firstWrong ? `<button class="main" onclick="train(${firstWrong.q.skill})">ابدأ بمهارة: ${SKILLS[firstWrong.q.skill].name}</button>` : ''}

    <h3>مراجعة الأسئلة</h3>
    ${res
      .map(
        (r, n) => `<details class="box ${r.ok ? 'ok' : 'no'}">
        <summary>
          ${r.ok ? '✓' : '✗'} سؤال ${ar(n + 1)} · ${SKILLS[r.q.skill].name}
          ${r.sec ? ` · ${ar(r.sec)} ث` : ''}
          ${r.ok && r.sec > 60 ? '<span class="badge slow">صحيح · بطيء</span>' : ''}
          ${r.p === undefined ? ' · لم تجب' : ''}
        </summary>
        <h2>${formatQuestionHtml(r.q.q)}</h2>
        ${renderDiagram(r.q.diagram)}
        <div class="narrow">
          ${renderOpts(r.q, r.p, true, false)}
          <div>الحل: ${formatMath(r.q.exp)}</div>
        </div>
      </details>`
      )
      .join('')}
    ${inside ? `<button class="main" onclick="mistakes()">حل أخطائي من جديد</button>` : `<a class="btn" href="#prices">اشترك لتكمل باقي الأسئلة</a>`}
  </div>`);
}

function toggleBuilderSkill(id) {
  if (builderCfg.skills.includes(id)) {
    if (builderCfg.skills.length === 1) return toast('اختر مهارة واحدة على الأقل.');
    builderCfg.skills = builderCfg.skills.filter((s) => s !== id);
  } else {
    builderCfg.skills.push(id);
  }
  intro();
}

function launchCustomExam() {
  let pool = allQuestions().filter((q) => builderCfg.skills.includes(q.skill));
  if (builderCfg.diff === 'hard') pool = pool.filter((q) => q.diff === 'hard');
  if (!pool.length) return toast('لا توجد أسئلة مطابقة لاختياراتك.');
  for (let a = pool.length - 1; a > 0; a--) {
    const b = (Math.random() * (a + 1)) | 0;
    [pool[a], pool[b]] = [pool[b], pool[a]];
  }
  const picked = pool.slice(0, Math.min(builderCfg.count, pool.length)).map((q) => q.id);
  const mins = builderCfg.pace === 0 ? 0 : Math.max(1, Math.ceil((picked.length * builderCfg.pace) / 60));
  startExam('custom', picked, mins);
}

function intro() {
  stop();
  const saved = load('qdexam_run', null);
  const hasSaved = saved && (saved.end > Date.now() || saved.end === 0 || saved.inBreak);
  const challengeDone = localStorage.getItem('qdchallenge_day') === today();
  const recent = examHistory.slice(0, 7);
  const chartItems = [...recent].reverse();

  show(`
    ${hasSaved ? `<div class="box hint row"><div><b>لديك اختبار غير مكتمل</b><br><small>يمكنك استكماله من حيث توقفت.</small></div><button class="main" onclick="resumeExam()">استكمال الاختبار الحالي</button></div>` : ''}

    <div class="cols">
      <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div>
          <h3>اختبار محاكي</h3>
          <small>اختر حجم الاختبار المناسب لك:</small>
          <div class="sim-picks" style="margin-top:10px">
            ${[
              ['short', '٢٠ سؤال · ٢٥ د'],
              ['full', 'كامل · ٣ أقسام'],
              ['sim90', '٩٠ سؤال · ٩٠ د'],
              ['sim100', '١٠٠ سؤال · ١٠٠ د']
            ]
              .map(([k, lbl]) => `<button class="chip ${simChoice === k ? 'on' : ''}" onclick="simChoice='${k}';intro()">${lbl}</button>`)
              .join('')}
          </div>
        </div>
        <button class="main" onclick="startExam(simChoice)">ابدأ الاختبار المحدد</button>
      </div>

      <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div>
          <h3>تحدي ٥ دقائق</h3>
          <p style="margin:8px 0 0;color:var(--mute)">٥ أسئلة عشوائية سريعة في ٥ دقائق للمراجعة اليومية.</p>
        </div>
        <button onclick="startExam('challenge')">${challengeDone ? 'تم تحدي اليوم (إعادة)' : 'ابدأ تحدي ٥ دقائق'}</button>
      </div>

      <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px">
        <div>
          <h3>مراجعة الأخطاء السريعة</h3>
          <p style="margin:8px 0 0;color:var(--mute)">اختبر نفسك في ٥ أسئلة عشوائية من أخطائك المسجلة.</p>
        </div>
        <button onclick="startRandomMistakes(5)">حل ٥ من أخطائي</button>
      </div>
    </div>

    <div class="box builder-grid">
      <h3>منشئ الاختبار المخصّص</h3>
      <div>
        <small style="display:block;margin-bottom:6px">المهارات المطلوبة</small>
        <div class="skill-picks">
          ${SKILLS.map((sk) => `<button class="chip ${builderCfg.skills.includes(sk.id) ? 'on' : ''}" onclick="toggleBuilderSkill(${sk.id})">${sk.name}</button>`).join('')}
        </div>
      </div>
      <div class="cols">
        <div>
          <small style="display:block;margin-bottom:6px">عدد الأسئلة</small>
          <div class="filters">
            ${[10, 15, 20, 30].map((c) => `<button class="chip ${builderCfg.count === c ? 'on' : ''}" onclick="builderCfg.count=${c};intro()">${ar(c)}</button>`).join('')}
          </div>
        </div>
        <div>
          <small style="display:block;margin-bottom:6px">سرعة المؤقت</small>
          <div class="filters">
            ${[
              [60, 'قياسي (٦٠ث/س)'],
              [45, 'مضغوط (٤٥ث/س)'],
              [0, 'بدون مؤقت']
            ]
              .map(([p, lbl]) => `<button class="chip ${builderCfg.pace === p ? 'on' : ''}" onclick="builderCfg.pace=${p};intro()">${lbl}</button>`)
              .join('')}
          </div>
        </div>
        <div>
          <small style="display:block;margin-bottom:6px">الصعوبة</small>
          <div class="filters">
            <button class="chip ${builderCfg.diff === 'all' ? 'on' : ''}" onclick="builderCfg.diff='all';intro()">مختلط</button>
            <button class="chip ${builderCfg.diff === 'hard' ? 'on' : ''}" onclick="builderCfg.diff='hard';intro()">صعب فقط</button>
          </div>
        </div>
      </div>
      <button class="main" onclick="launchCustomExam()">ابدأ الاختبار المخصّص</button>
    </div>

    ${recent.length ? `<div class="box">
      <h3>سجل الاختبارات السابقة</h3>
      <svg viewBox="0 0 350 110" style="width:100%;max-width:460px;display:block;margin:8px auto">
        ${chartItems
          .map((x, idx) => {
            const h = Math.round((x.pct / 100) * 65);
            const xPos = idx * 48 + 14;
            return `<rect x="${xPos}" y="${78 - h}" width="28" height="${Math.max(4, h)}" rx="6" fill="var(--pri)"/>
              <text x="${xPos + 14}" y="${73 - h}" text-anchor="middle" fill="var(--ink)" font-size="11">${ar(x.pct)}٪</text>
              <text x="${xPos + 14}" y="98" text-anchor="middle" fill="var(--mute)" font-size="10">${x.date.slice(5)}</text>`;
          })
          .join('')}
      </svg>
      <div class="list" style="margin-top:8px">
        ${recent
          .map(
            (h) => `<div class="row">
            <span><b>${h.label}</b> <small>· ${h.date}</small></span>
            <small>${ar(h.score)} من ${ar(h.total)} (${ar(h.pct)}٪) ${h.avgSec ? `· ${ar(h.avgSec)} ث/س` : ''}</small>
          </div>`
          )
          .join('')}
      </div>
    </div>` : ''}
  `);
}

// الحساب والنسخ الاحتياطي
function exportBackup() {
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    done,
    rev,
    log,
    flags,
    examDay,
    mine,
    times,
    user
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zubda-backup-${today()}.json`;
  a.click();
}

function importBackup(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (data.done) { done = data.done; put('qd2', done); }
      if (data.rev) { rev = data.rev; put('qdrev', rev); }
      if (data.log) { log = data.log; put('qdlog', log); }
      if (data.flags) { flags = data.flags; put('qdflag', flags); }
      if (data.examDay !== undefined) { examDay = data.examDay; put('qdexam', examDay); }
      if (data.mine) { mine = data.mine; put('qdmine', mine); }
      if (data.times) { times = data.times; put('qdtime', times); }
      if (data.user) { user = data.user; put('qduser', user); }
      toast('تم استعادة النسخة الاحتياطية بنجاح!');
      account();
    } catch (e) {
      toast('ملف النسخة الاحتياطية غير صالح.');
    }
  };
  reader.readAsText(file);
}

function getDailyLeaks() {
  const customLeaks = mine.filter((q) => q.isLeak || q.addedDate === today()).map((q) => q.id);
  const dStr = today();
  let seed = 0;
  for (let k = 0; k < dStr.length; k++) seed = (seed * 31 + dStr.charCodeAt(k)) >>> 0;
  const baseIds = BASE_QUESTIONS.map((q) => q.id);
  const daily = [];
  for (let k = 0; k < Math.min(8, baseIds.length); k++) {
    daily.push(baseIds[(seed + k * 11) % baseIds.length]);
  }
  return [...new Set([...customLeaks, ...daily])];
}

function profile() {
  stop();
  const totalSolved = Object.keys(done).length;
  const totalCorrect = Object.values(done).filter((v) => v === 1).length;
  const acc = totalSolved ? Math.round((totalCorrect / totalSolved) * 100) : 0;
  const timeVals = Object.values(times);
  const avgSec = timeVals.length ? Math.round(timeVals.reduce((a, b) => a + b, 0) / timeVals.length) : 0;
  const streak = getStreak();
  const days7 = Array.from({ length: 7 }, (_, i) => {
    const d = later(i - 6);
    return { d, count: (log[d] || []).length, label: d.slice(5) };
  });
  const maxC = Math.max(5, ...days7.map((x) => x.count));

  show(`
    <div class="stats-grid">
      <div class="stat-card"><b>${ar(totalSolved)}</b><small>سؤال محلول</small></div>
      <div class="stat-card"><b>${ar(acc)}٪</b><small>نسبة الدقة</small></div>
      <div class="stat-card"><b>${ar(streak)}</b><small>أيام متتالية</small></div>
      <div class="stat-card"><b>${avgSec ? ar(avgSec) + ' ث' : '—'}</b><small>متوسط وقت السؤال</small></div>
    </div>

    <div class="box">
      <h3>نشاط آخر ٧ أيام</h3>
      <svg viewBox="0 0 350 110" style="width:100%;max-width:460px;display:block;margin:8px auto 0">
        ${days7
          .map((x, idx) => {
            const h = Math.round((x.count / maxC) * 65);
            const xPos = idx * 48 + 14;
            return `<rect x="${xPos}" y="${78 - h}" width="28" height="${Math.max(3, h)}" rx="6" fill="var(--pri)"/>
              <text x="${xPos + 14}" y="${73 - h}" text-anchor="middle" fill="var(--ink)" font-size="11">${x.count ? ar(x.count) : ''}</text>
              <text x="${xPos + 14}" y="98" text-anchor="middle" fill="var(--mute)" font-size="10">${x.label}</text>`;
          })
          .join('')}
      </svg>
    </div>

    <div class="box">
      <h3>الإعدادات</h3>
      <div class="setting-row">
        <div>
          <b>المظهر</b>
          <br><small>التبديل بين الوضع الفاتح والوضع الداكن.</small>
        </div>
        <button class="theme-btn" onclick="toggleTheme()">${themeLabel()}</button>
      </div>
      <div class="setting-row">
        <div>
          <b>حجم الخط في الأسئلة</b>
          <br><small>اختر الحجم المريح لعينك.</small>
        </div>
        <div class="font-ctrl">
          <button onclick="setFontScale(-0.1)">أ-</button>
          <button onclick="setFontScale(0)">عادي</button>
          <button onclick="setFontScale(0.1)">أ+</button>
        </div>
      </div>
      <div class="setting-row">
        <div>
          <b>مراجعة أخطائي تلقائيًا عند الدخول</b>
          <br><small>حل ٥ أسئلة عشوائية من أخطائك في كل مرة تدخل فيها الموقع.</small>
        </div>
        <button class="chip ${autoMistakes ? 'on' : ''}" onclick="toggleAutoMistakes();profile()">${autoMistakes ? 'مفعّل' : 'متوقف'}</button>
      </div>
      <div class="setting-row">
        <div>
          <b>ميعاد اختبارك</b>
          <br><small>لتحديث هدفك اليومي تلقائيًا.</small>
        </div>
        <input type="date" style="width:auto" min="${later(1)}" value="${examDay}" onchange="examDay=this.value;put('qdexam',examDay);profile()">
      </div>
    </div>

    <div class="box">
      <h3>البيانات والحساب</h3>
      ${user ? `<div style="margin-bottom:8px">المستخدم: <b>${user.name}</b> (${user.email})</div>` : ''}
      <small style="display:block;margin-bottom:12px">بياناتك محفوظة محليًا على هذا الجهاز.</small>
      <div class="dash-actions">
        <button onclick="exportBackup()">تصدير نسخة احتياطية</button>
        <label class="btn" style="background:var(--card);color:var(--ink);border:1.5px solid var(--line)">
          استعادة نسخة
          <input type="file" accept=".json" style="display:none" onchange="importBackup(this)">
        </label>
        <button onclick="adminPrompt()">لوحة الإدارة</button>
      </div>
    </div>
  `);
}

function mistakes() { open_('study', 'mistakes'); }
function leaks() { open_('study', 'leaks'); }
function progress() { open_('profile'); }
function account() { open_('profile'); }

function open_(f, sub) {
  tab = f;
  if (f === 'study') return study(sub);
  ({
    dash,
    study,
    exam: intro,
    profile
  })[f]();
}

function adminPrompt() {
  const pin = prompt('أدخل رمز الإدارة (الافتراضي 1234):');
  if (pin === null) return;
  if (pin !== '1234') {
    toast('رمز غير صحيح');
    return;
  }
  admin();
}

function copyChallengeLink(ids, score, total, avgSec) {
  const myName = (user && user.name) || 'صديقك';
  const payload = [ids.join(','), encodeURIComponent(myName), score, total, avgSec || 0].join('|');
  const base = location.href.split('#')[0];
  const url = `${base}#challenge=${payload}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(
      () => toast('تم نسخ رابط التحدي! أرسله لصديقك الآن.'),
      () => prompt('انسخ رابط التحدي وأرسله لصديقك:', url)
    );
  } else {
    prompt('انسخ رابط التحدي وأرسله لصديقك:', url);
  }
}

function showFriendChallenge(payload) {
  const parts = payload.split('|');
  const ids = (parts[0] || '').split(',').filter((id) => getQ(id));
  if (!ids.length) return routeHome();
  const fc = {
    ids,
    name: decodeURIComponent(parts[1] || 'صديقك'),
    score: +(parts[2] || 0),
    total: +(parts[3] || ids.length),
    avgSec: +(parts[4] || 0)
  };
  show(`<div class="box narrow">
    <h3>تحدي من ${fc.name}</h3>
    <p>تحدّاك <b>${fc.name}</b> في <b>${ar(ids.length)}</b> أسئلة قدرات كمي.</p>
    <div class="stats-grid">
      <div class="stat-card"><b>${ar(fc.score)} / ${ar(fc.total)}</b><small>نتيجة ${fc.name}</small></div>
      <div class="stat-card"><b>${fc.avgSec ? ar(fc.avgSec) + ' ث' : '—'}</b><small>متوسط سرعته</small></div>
    </div>
    <button class="main" onclick="launchFriendChallenge(${JSON.stringify(fc).replace(/"/g, "'")})">اقبل التحدي وابدأ الآن</button>
    <a class="btn" style="background:var(--card);color:var(--ink);border:1.5px solid var(--line)" href="#home">العودة للرئيسية</a>
  </div>`, 'home');
}

function launchFriendChallenge(fc) {
  friendChallenge = fc;
  const mins = Math.max(2, Math.ceil((fc.ids.length * 60) / 60));
  startExam('custom', fc.ids, mins);
}

function routeHome() {
  location.hash = 'home';
}

function heroCharactersSvg() {
  return `<div class="hero-chars" aria-hidden="true">
    <svg viewBox="0 0 140 190">
      <path d="M35 185 L44 105 Q70 95 96 105 L105 185 Z" fill="#FFFDF8" stroke="#261C12" stroke-width="2.5"/>
      <line x1="70" y1="102" x2="70" y2="145" stroke="#D8CEBA" stroke-width="2"/>
      <circle cx="70" cy="66" r="24" fill="#F2C29B" stroke="#261C12" stroke-width="2.5"/>
      <circle cx="62" cy="66" r="2.8" fill="#261C12"/>
      <circle cx="78" cy="66" r="2.8" fill="#261C12"/>
      <path d="M63 77 Q70 83 77 77" fill="none" stroke="#261C12" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M40 52 Q70 28 100 52 L110 120 Q95 125 88 100 L88 64 Q70 55 52 64 L52 100 Q45 125 30 120 Z" fill="#FFFFFF" stroke="#261C12" stroke-width="2.2"/>
      <path d="M44 52 Q70 32 96 52 L92 60 Q70 48 48 60 Z" fill="#C92A2A"/>
      <path d="M36 86 L48 86 M92 86 L104 86 M34 102 L46 102 M94 102 L106 102" stroke="#C92A2A" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="70" cy="44" rx="22" ry="5.5" fill="none" stroke="#1A140E" stroke-width="6"/>
    </svg>
    <svg viewBox="0 0 140 190">
      <path d="M34 185 L44 96 Q70 88 96 96 L106 185 Z" fill="#1B1918" stroke="#000" stroke-width="2.5"/>
      <path d="M40 68 Q40 34 70 34 Q100 34 100 68 L104 118 Q70 126 36 118 Z" fill="#23201F" stroke="#000" stroke-width="2.5"/>
      <circle cx="70" cy="68" r="21" fill="#F5C9A6" stroke="#261C12" stroke-width="2"/>
      <circle cx="62" cy="67" r="2.7" fill="#261C12"/>
      <circle cx="78" cy="67" r="2.7" fill="#261C12"/>
      <path d="M64 77 Q70 82 76 77" fill="none" stroke="#261C12" stroke-width="2.3" stroke-linecap="round"/>
      <line x1="70" y1="108" x2="70" y2="180" stroke="#F4B41A" stroke-width="1.5" stroke-dasharray="4,4"/>
    </svg>
  </div>`;
}

const card = (t, d) => `<div class="box"><h3>${t}</h3><div>${d}</div></div>`;
const plans = () => `<div class="cols">
  <div class="box"><h3>المجانية</h3><p>١٠ أسئلة بشرح فوري، من غير تسجيل.</p><a class="btn" href="#try">جرّب الآن</a></div>
  <div class="box"><h3>الكاملة</h3><p>كل الأسئلة، الاختبار المحاكي، دفتر الأخطاء وتقرير المهارات.</p><p><b>السعر يُعلن قريبًا</b></p><a class="btn" href="#login">اشترك</a></div>
</div>`;

const PAGES = {
  home: () => `<div class="hero split">
    <div>
      <p class="hero-welcome">أهلاً بدكتور الغد، مهندس المستقبل، مربي الأجيال القادم، حامي المملكة وشيخ الشيوخ.. أهلاً بمستقبل المملكة وحاميها، أيًا كان حلمك اجعلنا جزءًا منه.. أهلاً بك في الزبده</p>
      <h1>اعرف إنت بتغلط فين في الكمي، وذاكره</h1>
      <p>تدريب على القدرات بشرح فوري وتقرير لكل مهارة.</p>
      <a class="btn" href="#try">جرّب ١٠ أسئلة مجانًا</a>
      <a class="btn" href="#prices">الأسعار</a>
    </div>
    <div>
      ${heroCharactersSvg()}
      <div class="box" style="margin-top:14px">
        <small>${SKILLS[BASE_QUESTIONS[0].skill].name}</small>
        <h2>${formatQuestionHtml(BASE_QUESTIONS[0].q)}</h2>
        ${renderOpts(BASE_QUESTIONS[0], BASE_QUESTIONS[0].ans, true, false)}
      </div>
    </div>
  </div>
  <h3>المميزات</h3>
  <div class="cols">
    ${card('شرح فوري', 'تلميح ثم حل مختصر لكل سؤال.')}
    ${card('اختبار بمؤقت', '٢٠ سؤالًا مع مسودة حل واستبعاد اختيارات.')}
    ${card('دفتر أخطاء ذكي', 'مراجعة متباعدة (١، ٣، ٧ أيام) لعدم تكرار الخطأ.')}
  </div>
  <h3>تبدأ إزاي</h3>
  <div class="cols">
    ${card('١. جرّب', 'حل الأسئلة المجانية فورًا.')}
    ${card('٢. تدرّب', 'ركّز على المهارة الأضعف لديك.')}
    ${card('٣. تابع', 'راقب دقتك وسلسلة أيامك.')}
  </div>
  <h3>الأسعار</h3>${plans()}`,

  courses: () => `<h3>تأسيس الكمي: المسار الكامل</h3>
    <div>${ar(allQuestions().length)} سؤالًا مقسمة على ${ar(SKILLS.length)} مهارات أساسية.</div>
    <div class="list">${SKILLS.map((sk) => `<div class="row"><b>${sk.name}</b><small>${ar(bySkill(sk.id).length)} أسئلة</small></div>`).join('')}</div>`,

  prices: () => `<h3>الأسعار</h3>${plans()}`,

  faq: () => `<h3>الأسئلة الشائعة</h3>
    ${[
      ['هل أقدر أجرب قبل الاشتراك؟', 'أيوه، ١٠ أسئلة مجانية بشرح فوري من غير تسجيل.'],
      ['هل يعمل على الموبايل وبدون إنترنت؟', 'أيوه، متجاوب مع الموبايل والكمبيوتر ويمكن تثبيته كتطبيق (PWA).'],
      ['كيف أحافظ على تقدمي لو غيّرت جهازي؟', 'من صفحة «حسابي» تقدر تصدّر نسخة احتياطية وتستعيدها على أي جهاز تاني.']
    ]
      .map(([q, a]) => `<details class="box"><summary>${q}</summary><div style="margin-top:8px">${a}</div></details>`)
      .join('')}`,

  login: () => `<div class="box narrow">
    <h3>تسجيل الدخول</h3>
    <input id="uname" placeholder="الاسم" value="${user ? user.name : ''}">
    <input id="uemail" type="email" placeholder="البريد الإلكتروني" value="${user ? user.email : ''}">
    <small>التسجيل حاليًا يحفظ ملفك محليًا على جهازك مع إمكانية الدخول التجريبي الفوري.</small>
    <button class="main" onclick="doLogin()">دخول للتدريب</button>
  </div>`,

  contact: () => `<div class="box narrow">
    <h3>تواصل معنا</h3>
    <p>لو عندك اقتراح، ملاحظة على سؤال، أو مشكلة تقنية، تقدر تبعتلنا رسالتك هنا:</p>
    <input id="cname" placeholder="اسمك">
    <input id="cemail" type="email" placeholder="بريدك الإلكتروني">
    <textarea id="cmsg" placeholder="اكتب رسالتك..."></textarea>
    <button class="main" onclick="toast('تم حفظ رسالتك محليًا! عند ربط البريد أو الخادم سيتم إرسالها تلقائيًا.')">إرسال</button>
  </div>`,

  privacy: () => `<div class="box narrow">
    <h3>سياسة الخصوصية</h3>
    <p>نحترم خصوصيتك. حاليًا تُحفظ جميع بيانات تدريبك وإجاباتك محليًا داخل متصفحك فقط (localStorage) ولا يتم إرسالها أو مشاركتها مع أي طرف ثالث.</p>
  </div>`,

  terms: () => `<div class="box narrow">
    <h3>الشروط والأحكام</h3>
    <p>منصة «الزبده» مخصصة للتدريب الشخصي على اختبارات القدرات الكمي. لا يُسمح بإعادة نشر الأسئلة أو الشروحات تجاريًا دون إذن مسبق.</p>
  </div>`,

  refund: () => `<div class="box narrow">
    <h3>سياسة الاسترجاع</h3>
    <p>عند تفعيل الباقات المدفوعة، يحق للمشترك طلب استرجاع كامل المبلغ خلال ٧ أيام من تاريخ الاشتراك في حال وجود مشكلة تقنية لم يتم حلها.</p>
  </div>`
};

function doLogin() {
  const name = (document.getElementById('uname').value || '').trim() || 'متدرب الزبده';
  const email = (document.getElementById('uemail').value || '').trim() || 'student@zubda.local';
  user = { name, email };
  put('qduser', user);
  location.hash = 'app';
}

function route() {
  stop();
  const h = location.hash.slice(1) || 'home';
  if (h.startsWith('challenge=')) {
    inside = false;
    return showFriendChallenge(h.slice(10));
  }
  inside = h === 'app';
  if (inside) {
    if (autoMistakes && !sessionStorage.getItem('qd_auto_ran') && wrongIds().length > 0) {
      sessionStorage.setItem('qd_auto_ran', '1');
      toast('مراجعة تلقائية: ٥ أسئلة عشوائية من أخطائك');
      return startRandomMistakes(5);
    }
    return open_('dash');
  }
  if (h === 'try') return start(['q1', 'q5', 'q14', 'q18', 'q45', 'q17', 'q34', 'q10', 'q25', 'q40']);
  const pg = PAGES[h] ? h : 'home';
  show(PAGES[pg](), pg);
}

// لوحة الإدارة
const esc = (t) =>
  t.trim().replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const val = (id) => document.getElementById(id).value;

function admin() {
  stop();
  const f = (id, l) => `<label>${l}<input id="${id}"></label>`;
  show(`<div class="narrow">
    <div class="row">
      <h3>لوحة الإدارة</h3>
      <button onclick="open_('account')">رجوع</button>
    </div>
    <small>الأسئلة المضافة تُحفظ محليًا على هذا الجهاز. يمكنك تصديرها لإضافتها لملف الأسئلة الرسمي.</small>
    <div class="box" style="display:flex;flex-direction:column;gap:10px">
      <label>المهارة<select id="as">${SKILLS.map((sk) => `<option value="${sk.id}">${sk.name}</option>`).join('')}</select></label>
      <label>الصعوبة<select id="ad"><option value="easy">سهل</option><option value="medium" selected>متوسط</option><option value="hard">صعب</option></select></label>
      ${f('aq', 'السؤال')}
      ${LETTERS.map((l, n) => f('a' + n, 'الاختيار ' + l)).join('')}
      <label>الإجابة الصحيحة<select id="ac">${LETTERS.map((l, n) => `<option value="${n}">${l}</option>`).join('')}</select></label>
      ${f('ae', 'الشرح')}
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="aleak" style="width:auto;min-height:auto"> إضافة إلى تسريبات اليوم</label>
      <div class="row">
        <button class="main" onclick="addQ()">أضف السؤال</button>
        <button onclick="exportQuestions()">تصدير الأسئلة المضافة</button>
      </div>
      <b id="am"></b>
    </div>
    <h3>أسئلتك المضافة (${ar(mine.length)})</h3>
    ${mine
      .map(
        (m, n) => `<div class="box row">
        <span>${m.q}</span>
        <button onclick="delQ(${n})">حذف</button>
      </div>`
      )
      .join('')}
  </div>`);
}

function addQ() {
  const qText = esc(val('aq'));
  const opts = [0, 1, 2, 3].map((n) => esc(val('a' + n)));
  const exp = esc(val('ae'));
  if (!qText || !exp || opts.some((x) => !x)) {
    document.getElementById('am').textContent = 'املأ كل الخانات';
    return;
  }
  mine.push({
    id: 'c' + Date.now(),
    skill: +val('as'),
    q: qText,
    opts,
    ans: +val('ac'),
    exp,
    diff: val('ad'),
    isLeak: !!document.getElementById('aleak').checked,
    addedDate: today(),
    diagram: null
  });
  put('qdmine', mine);
  admin();
}

function delQ(n) {
  const removed = mine[n];
  if (!removed) return;
  mine.splice(n, 1);
  put('qdmine', mine);
  // حذف بيانات السؤال المحذوف فقط دون مسح سجل المذاكرة اليومي
  delete done[removed.id];
  delete rev[removed.id];
  flags = flags.filter((id) => id !== removed.id);
  put('qd2', done);
  put('qdrev', rev);
  put('qdflag', flags);
  admin();
}

function exportQuestions() {
  const blob = new Blob([JSON.stringify(mine, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'custom-questions.json';
  a.click();
}

// اختصارات لوحة المفاتيح أثناء التدريب/الاختبار
document.addEventListener('keydown', (e) => {
  if (!list.length || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (['1', '2', '3', '4'].includes(e.key)) {
    choose(+e.key - 1);
  } else if (e.key === 'ArrowLeft' && idx + 1 < list.length) {
    go(idx + 1);
  } else if (e.key === 'ArrowRight' && idx > 0) {
    go(idx - 1);
  }
});

// تسجيل Service Worker للعمل كتطبيق PWA (على HTTP/HTTPS فقط)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

window.addEventListener('hashchange', route);
route();
