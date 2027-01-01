// منطق تطبيق الزبده - تدريب القدرات الكمي
const $ = document.getElementById('app');
const LETTERS = ['أ', 'ب', 'ج', 'د'];
const DIFF_LABEL = { easy: 'سهل', medium: 'متوسط', hard: 'صعب' };
const DAY = 864e5;
const MARK = '<img src="icon-192.png" alt="" width="34" height="34" style="vertical-align:middle;margin-inline-end:8px">';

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

// حذف تقدم أسئلة البنك القديم المحذوفة (أسئلة السحابة تبدأ بـ p ولا تتأثر)
const isGone = (id) => /^[qn]\d+$/.test(id) && !BASE_QUESTIONS.some((q) => q.id === id);
function purgeRemoved() {
  [['qd2', done], ['qdrev', rev], ['qdtime', times], ['qd_mcounts', mistakeCounts]].forEach(([key, obj]) => {
    const old = Object.keys(obj || {}).filter(isGone);
    old.forEach((id) => delete obj[id]);
    if (old.length) put(key, obj);
  });
  if (Array.isArray(flags) && flags.some(isGone)) {
    flags = flags.filter((id) => !isGone(id));
    put('qdflag', flags);
  }
  const run_ = load('qdexam_run', null);
  if (run_ && (run_.list || []).some(isGone)) localStorage.removeItem('qdexam_run');
}

// طريقة سريعة حسب نوع السؤال
const QUICK = [
  [/يبين الجدول/, 'اقرأ السؤال قبل الجدول. وفي المتوسط: اختر رقمًا قريبًا واجمع الفروق عنه.'],
  [/فئة|فئتي|فئات/, 'افترض الكل من فئة واحدة، ثم اقسم الفرق على فرق الفئتين. ولو الأعداد متساوية اقسم المبلغ على مجموع الفئات.'],
  [/عمر/, 'جرّب الاختيارات على شرط السؤال، وتذكّر أن فرق العمرين ثابت.'],
  [/أكمل النمط|العدد التالي/, 'احسب الفروق أولًا، ولو ما ظهرت قاعدة جرّب الضرب أو المربعات أو مجموع السابقين.'],
  [/قارن/, 'لا تكمل الحساب إذا اتضح الأكبر. ومع المجهول جرّب صفر و١ وعدد سالب وكسر.'],
  [/عقربي/, 'عند الساعة التامة: كل ساعة بين العقربين تساوي ٣٠ درجة.'],
  [/اليوم بعد/, 'خذ باقي القسمة على ٧ فقط وعدّه من اليوم.'],
  [/خصم|ارتفع|٪/, 'احسب ١٠٪ أولًا ثم ضاعفها، أو اضرب مباشرة في النسبة المتبقية.'],
  [/معًا/, 'لعاملين: حاصل الضرب ÷ المجموع.'],
  [/متوسط/, 'المتوسط الجديد + (الزيادة × عدد الأعداد القديمة) = العدد الجديد.'],
  [/نسبة|بنسبة/, 'اجمع أجزاء النسبة، واقسم المبلغ عليها، ثم اضرب في الجزء المطلوب.'],
  [/متتالية/, 'الأوسط = المجموع ÷ عدد الأعداد.'],
  [/[٠-٩]س|(^|[\s(])س([\s^)،؟=]|$)/, 'عوّض بالاختيارات في المعادلة، وابدأ بالأوسط.']
];
// مدرب السرعة: يبدأ بما حللته صح لكن ببطء، ثم يكمل بأسئلة جديدة
const TARGET_SEC = 60;
let speedList = null;
function speedDrill() {
  const all = allQuestions();
  const slow = all.filter((q) => done[q.id] === 1 && times[q.id] > TARGET_SEC).map((q) => q.id);
  const fresh = shuffled(all.filter((q) => !(q.id in done)).map((q) => q.id));
  start([...shuffled(slow), ...fresh].slice(0, 10));
  speedList = list;
  stepSpeed();
  show_speed();
}
function show_speed() {
  const bar = document.querySelector('.q-meta');
  if (!bar || list !== speedList || document.getElementById('spd')) return;
  bar.insertAdjacentHTML('beforeend', '<small id="spd" class="badge"></small>');
  stepSpeed();
}
function stepSpeed() {
  const el = document.getElementById('spd');
  if (!el) return;
  if (!qStart) return void (el.textContent = 'تم');
  const left = TARGET_SEC - Math.round((Date.now() - qStart) / 1000);
  el.textContent = left >= 0 ? `⏱ ${ar(left)}` : `تأخرت ${ar(-left)} ث`;
}
setInterval(() => {
  show_speed();
  stepSpeed();
}, 500);

function solutionHtml(q) {
  const steps = String(q.exp || '').split(/(?:\.|،)\s+/).map((x) => x.replace(/\.$/, '').trim()).filter(Boolean);
  const quick = QUICK.find(([re]) => re.test(q.q));
  const tip = quick ? quick[1] : (SKILLS[q.skill] || {}).tip;
  const body = steps.length > 1 ? `<ol>${steps.map((x) => `<li>${formatMath(x)}</li>`).join('')}</ol>` : `<div>${formatMath(q.exp)}</div>`;
  const t = times[q.id];
  const speed = t ? `<p>وقتك: ${ar(t)} ث · ${t <= TARGET_SEC ? 'ضمن الهدف 👏' : 'الهدف ٦٠ ث، جرّب الطريقة السريعة'}</p>` : '';
  return speed + `<b>خطوات الحل:</b>${body}${tip ? `<p><b>⚡ طريقة سريعة:</b> ${tip}</p>` : ''}`;
}
purgeRemoved();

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

// يمنع حقن HTML من الأسماء القادمة من الروابط أو الإدخال
const clean = (t) => String(t || '').replace(/[<>&"'`\\]/g, '').slice(0, 40);
if (user) user = { name: clean(user.name), email: clean(user.email) };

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
  const t = text.match(/^([^(]*)\(([^()]*\|[^()]*)\)([\s\S]*)$/);
  if (t) {
    const rows = t[2].split('|').map((row) => {
      const [head, ...rest] = row.split(':');
      return `<tr><th style="border:1px solid var(--line);padding:6px 10px">${head.trim()}</th><td style="border:1px solid var(--line);padding:6px 10px">${rest.join(':').trim()}</td></tr>`;
    });
    return `<div class="q-text">${formatMath(t[1].trim())}</div><table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:.9em">${rows.join('')}</table><div class="q-text">${formatMath(t[3].replace(/^[\s،,]+/, ''))}</div>`;
  }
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
  community: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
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

const AVATARS = [
  ['av1', 'نجم', '<polygon points="12 2 15 8.5 22 9.3 17 14 18.3 21 12 17.5 5.7 21 7 14 2 9.3 9 8.5"/>'],
  ['av2', 'طموح', '<path d="M12 2l3 7h7l-5.5 4.2 2 6.8-6.5-4.3L5.5 20l2-6.8L2 9h7z"/><circle cx="12" cy="12" r="2"/>'],
  ['av3', 'قلم', '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'],
  ['av4', 'تاج', '<path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8z"/>'],
  ['av5', 'درع', '<path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>'],
  ['av6', 'مصباح', '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.3 1 2.3h6c0-1 .3-1.7 1-2.3A7 7 0 0 0 12 2z"/>'],
  ['av7', 'بوصلة', '<circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5"/>'],
  ['av8', 'هدف', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>']
];

function avatarSvg(id, size = 36) {
  const found = AVATARS.find((a) => a[0] === id) || AVATARS[0];
  return `<span class="avatar-badge" style="width:${size}px;height:${size}px"><svg viewBox="0 0 24 24" width="${Math.round(size * 0.6)}" height="${Math.round(size * 0.6)}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${found[2]}</svg></span>`;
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

// تقسيم «أقسام المذكرات» لمجموعات من ٤٠ سؤالًا بنفس ترتيبها (المعرفات لا تتغير)
const GROUP_SKILL = 8;
const GROUP_SIZE = 40;
function assignGroups() {
  BASE_QUESTIONS.filter((q) => q.skill === GROUP_SKILL).forEach((q, i) => (q.group = Math.floor(i / GROUP_SIZE) + 1));
}
assignGroups();
let groupsOpen = false;
const skillName = (q) => (q.group ? `مذكرات · مجموعة ${ar(q.group)}` : (SKILLS[q.skill] || SKILLS[0]).name);

function groupsHtml() {
  const qs = bySkill(GROUP_SKILL);
  if (!qs.length) return '';
  const nums = [...new Set(qs.map((q) => q.group).filter(Boolean))];
  return `<details class="box" ${groupsOpen ? 'open' : ''} ontoggle="groupsOpen=this.open">
    <summary><b>أقسام المذكرات</b> <small>${ar(qs.length)} سؤال في ${ar(nums.length)} مجموعة</small></summary>
    <div class="group-grid">
      ${nums
        .map((g) => {
          const items = qs.filter((q) => q.group === g);
          const solved = items.filter((q) => q.id in done).length;
          const ok = items.filter((q) => done[q.id] === 1).length;
          return `<button onclick="trainGroup(${g})"><b>مجموعة ${ar(g)}</b><small>${solved ? `${ar(ok)} صح من ${ar(solved)}` : `${ar(items.length)} سؤال`}</small>
            <span class="bar"><span style="width:${(solved / items.length) * 100}%"></span></span></button>`;
        })
        .join('')}
    </div>
  </details>`;
}

function trainGroup(g) {
  stop();
  const ids = bySkill(GROUP_SKILL).filter((q) => q.group === g).map((q) => q.id);
  const first = ids.findIndex((id) => !(id in done));
  start(first > 0 ? ids.slice(first).concat(ids.slice(0, first)) : ids);
}

// جلسة اليوم: أخطاء مستحقة + أسئلة من أضعف مهارة + أسئلة جديدة
const shuffled = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
function weakestSkill() {
  const stats = {};
  allQuestions().forEach((q) => {
    if (!(q.id in done)) return;
    const k = q.group ? 'g' + q.group : 's' + q.skill;
    stats[k] = stats[k] || { n: 0, bad: 0, k };
    stats[k].n++;
    if (done[q.id] === 0) stats[k].bad++;
  });
  return Object.values(stats).filter((x) => x.bad).sort((a, b) => b.bad / b.n - a.bad / a.n)[0];
}
function sessionPlan() {
  const due = shuffled(dueNow()).slice(0, 5);
  const fresh = allQuestions().filter((q) => !(q.id in done) && !due.includes(q.id));
  const w = weakestSkill();
  const weak = w ? shuffled(fresh.filter((q) => (q.group ? 'g' + q.group : 's' + q.skill) === w.k)).slice(0, 5).map((q) => q.id) : [];
  const rest = shuffled(fresh.map((q) => q.id).filter((id) => !weak.includes(id))).slice(0, 15 - due.length - weak.length);
  return { due, weak, rest };
}
function dailySession() {
  stop();
  const p = sessionPlan();
  start([...p.due, ...p.weak, ...p.rest]);
}

// البلاغ يُحفظ على الجهاز ويُنسخ ليرسله الطالب
function report_(id) {
  const reports = load('qdreports', {});
  reports[id] = today();
  put('qdreports', reports);
  const q = getQ(id);
  const text = `بلاغ عن غلط في سؤال بمنصة الزبده\nرقم السؤال: ${id}${q.diagram && q.diagram.src ? `\nالصورة: ${q.diagram.src}` : ''}\nالمشكلة: `;
  sendToTeam(text);
}

// قالب الزبدة: يمتلئ مع الهدف اليومي
function butterBar(n, goal) {
  const pct = Math.min(100, Math.round((n / goal) * 100));
  return `<div class="butter" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="هدف اليوم">
    <div class="butter-fill" style="width:${pct}%"></div>
    <span>${pct >= 100 ? 'الزبدة اكتملت' : `${ar(n)} من ${ar(goal)}`}</span>
  </div>`;
}

// الشخصيتان تتفاعلان مع الإجابة
function mascotReaction(ok) {
  let svg = heroCharactersSvg();
  if (!ok) svg = svg.split('M66 122Q80 146 94 122Z').join('M66 136Q80 122 94 136Z').split('<path d="M73 133Q80 129 87 133Q80 140 73 133Z" fill="#F07A72"/>').join('');
  return `<div class="react ${ok ? 'happy' : 'sad'}"><p class="bubble">${pickOne(ok ? CHEERS : COMFORT)}</p>${svg}</div>`;
}

// رحلة الزبدة: مستوى الطالب حسب عدد إجاباته الصحيحة
const LEVELS = [[0, 'حليب'], [25, 'قشطة'], [100, 'زبدة'], [300, 'سمنة بلدي'], [700, 'ملك الزبدة']];
function journeyHtml() {
  const ok = Object.values(done).filter((v) => v === 1).length;
  const at = LEVELS.reduce((a, l, i) => (ok >= l[0] ? i : a), 0);
  const next = LEVELS[at + 1];
  return `<section class="box journey">
    <div class="row"><h3>رحلة الزبدة</h3><small>${next ? `باقي ${ar(next[0] - ok)} إجابة صح لمستوى «${next[1]}»` : 'وصلت لأعلى مستوى'}</small></div>
    <ol>${LEVELS.map(([, name], i) => `<li class="${i < at ? 'past' : i === at ? 'here' : ''}"><i></i><span>${name}</span></li>`).join('')}</ol>
  </section>`;
}

const CHEERS = ['زبدة الزبدة!', 'الله عليك!', 'كذا الشغل!', 'وحش الكمي!'];
const COMFORT = ['ولا يهمك، ركّز في الحل', 'هالغلطة ما راح تنساها', 'قرّبت، جرّب اللي بعده'];
const pickOne = (a) => a[(Math.random() * a.length) | 0];

// رشّة مكعبات زبدة مع الإجابة الصحيحة
function butterBurst() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'burst';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 26; i++) {
    const p = document.createElement('i');
    p.style.cssText = `--x:${Math.round(Math.random() * 320 - 160)}px;--y:${Math.round(-60 - Math.random() * 260)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;background:${pickOne(['#FFD54A', '#F4B41A', '#FFF0A8', '#4FB3A5', '#C4262E'])}`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1100);
}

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
  sendEvent('answer', id, Boolean(ok));
  scheduleSync();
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
  recordWeeklySnapshot();
}

function getMistakeCategory(q) {
  if (!q) return 'الحساب والمسائل المتنوعة';
  if (q.group) return skillName(q);
  if (q.skill === 9) return 'التسريبات';
  if (q.skill === 10) return 'الهندسة';
  if (q.skill === 11) return 'تفسير البيانات';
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
  const cloudStreak = typeof profile_ !== 'undefined' && profile_ ? Number(profile_.streak_days || 0) : 0;
  return Math.max(streak, cloudStreak);
}

const PUB = [
  ['home', 'الرئيسية'],
  ['courses', 'الدورات'],
  ['try', 'جرّب مجانًا'],
  ['prices', 'السعر'],
  ['faq', 'الأسئلة الشائعة']
];
const APP_NAV = [
  ['dash', 'الرئيسية'],
  ['study', 'التدرّب'],
  ['exam', 'الاختبارات'],
  ['community', 'المجتمع'],
  ['profile', 'ملفي']
];
let studyTab = 'skills';
let simChoice = 'short';
let communityTab = 'leaderboard';
let lbMode = 'today';
let currentGroupId = null;

function show(html, pg) {
  if (inside) {
    const title = (APP_NAV.find(([f]) => f === tab) || [, 'الرئيسية'])[1];
    const streak = getStreak();
    const adminOn = typeof isAdmin === 'function' && isAdmin();
    $.innerHTML = `
      <div class="shell">
        <nav class="side">
          <div class="brand">
            <a href="#home"><h3>${MARK}الزبده</h3></a>
            <small>تدريب القدرات الكمي</small>
          </div>
          ${APP_NAV.map(([f, n]) => `<button class="${f === tab ? 'on' : ''}" onclick="open_('${f}')">${svgIcon(f)}<span>${n}</span></button>`).join('')}
          <div class="side-foot">
            ${adminOn ? `<button class="admin-entry" onclick="location.href='admin.html'">لوحة الإدارة</button>` : ''}
            <button class="theme-btn" onclick="toggleTheme()">${themeLabel()}</button>
            <button onclick="location.hash='home'">الخروج للرئيسية</button>
          </div>
        </nav>
        <div class="app-main">
          <div class="app-topbar">
            <h2>${MARK}<span>${title}</span></h2>
            <div class="row">
              ${adminOn ? `<button class="chip on admin-entry" onclick="location.href='admin.html'">لوحة الإدارة</button>` : ''}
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
        <a class="logo" href="#home">${MARK}الزبده</a>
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
          ['terms', 'الشروط']
        ]
          .map(([f, n]) => `<a href="#${f}">${n}</a>`)
          .join('')}
      </footer>`;
  }
  scrollTo(0, 0);
  countUp();
}

// الأرقام تعد من صفر في بطاقات الإحصائيات
function countUp() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.stat-card b').forEach((el) => {
    const text = el.textContent;
    if (!/^[٠-٩]+[^٠-٩\/]*$/.test(text)) return;
    const digits = text.match(/^[٠-٩]+/)[0];
    const target = +[...digits].map((d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).join('');
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 700);
      el.textContent = ar(Math.round(target * k)) + text.slice(digits.length);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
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
  const pic = arguments[0];
  if (pic && pic.type === 'img') {
    return `<img src="${pic.src}" alt="صورة السؤال" onerror="this.outerHTML='<p>ما تحمّلت صورة السؤال. تأكد من الاتصال، أو بلّغ عنها.</p>'" style="display:block;width:100%;max-width:700px;margin:12px auto;border-radius:10px;background:#fff">`;
  }
  if (!d) return '';
  if (d.type === 'svg') return d.svg;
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
    ${SKILLS.filter((sk) => sk.id !== GROUP_SKILL && bySkill(sk.id).length).map((sk) => {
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
    <div>حليت ${ar(n)} من هدف ${ar(goal)}</div>
    <div class="bar"><div style="width:${Math.min(100, (n / goal) * 100)}%"></div></div>
    <div class="row" style="margin-top:8px">
      <small>مراجعة مستحقة: ${ar(dueNow().length)}</small>
      ${days > 0 ? `<small>باقي على اختبارك ${ar(days)} يوم</small>` : ''}
    </div>
    <label style="display:block;margin-top:8px">
      <small>موعد اختبارك</small>
      <input type="date" min="${later(1)}" value="${examDay}" onchange="examDay=this.value;put('qdexam',examDay);dash()">
    </label>
  </div>`;
}

const emptyBox = () => `<div class="box"><h3>الأسئلة قريبًا</h3><p>نجهّز لك أسئلة جديدة، ارجع لنا بعد شوي.</p></div>`;

function dash() {
  stop();
  if (!allQuestions().length) return show(emptyBox());
  const placed = !!localStorage.getItem('qdplace');
  const savedExam = load('qdexam_run', null);
  const hasSavedExam = savedExam && (savedExam.end > Date.now() || savedExam.end === 0 || savedExam.inBreak);
  const challengeDone = localStorage.getItem('qdchallenge_day') === today();
  const n = (log[today()] || []).length;
  const days = examDay ? Math.ceil((new Date(examDay) - new Date(today())) / DAY) : 0;
  const rest = Math.max(0, allQuestions().length - Object.keys(done).length);
  const goal = days > 0 ? Math.max(1, Math.ceil((rest + n) / days)) : 10;
  const leaksCount = getDailyLeaks().length;
  const plan = sessionPlan();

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

    <section class="today">
      <div class="row">
        <div class="row">
          ${avatarSvg((user && user.avatar) || 'av1', 40)}
          <h3>مرحبًا${user && user.name ? '، ' + user.name : ''}</h3>
        </div>
        ${days > 0 ? `<span class="badge medium">باقي على اختبارك ${ar(days)} يوم</span>` : ''}
      </div>
      ${butterBar(n, goal)}
      <p>جلسة اليوم: ${[plan.due.length && `${ar(plan.due.length)} من أخطائك`, plan.weak.length && `${ar(plan.weak.length)} من أضعف جزء`, plan.rest.length && `${ar(plan.rest.length)} جديدة`].filter(Boolean).join('، ') || 'خلّصت كل الأسئلة'}</p>
      <button class="main big" onclick="dailySession()">ابدأ جلسة اليوم</button>
    </section>

    <h3 class="sec">الخطوة الجاية</h3>
    ${
      !placed
        ? `<div class="box row"><div><b>حدد مستواك في دقيقتين</b><br><small>سؤال من كل مهارة لنقترح عليك نقطة البداية الأنسب.</small></div><button onclick="placement()">ابدأ تحديد المستوى</button></div>`
        : topCat
        ? `<div class="box hint row"><div><b>ركّز هنا: ${topCat[0]}</b><br><small>هذا أكثر مجال فيه أخطاء مسجلة لديك (${ar(topCat[1])} أسئلة).</small></div><button class="main" onclick="start(${JSON.stringify(catIds[topCat[0]]).replace(/"/g, "'")})">تدرّب عليها الآن</button></div>`
        : `<div class="box row"><div><b>استمر في التقدم</b><br><small>تصفح المهارات واختر ما يناسبك.</small></div><button onclick="open_('study')">تصفح المهارات</button></div>`
    }

    <h3 class="sec">تحديات</h3>
    <div class="tiles">
      <button onclick="resume()"><b>${Object.keys(done).length ? 'كمّل تدريبك' : 'ابدأ التدريب'}</b><small>من آخر نقطة</small></button>
      <button onclick="startExam('challenge')"><b>تحدي ٥ دقائق</b><small>${challengeDone ? 'خلّصته اليوم' : '٥ أسئلة'}</small></button>
      <button onclick="speedDrill()"><b>مدرب السرعة</b><small>٦٠ ثانية للسؤال</small></button>
      <button onclick="streakGame()"><b>تحدي السلسلة</b><small>أفضل رقم: ${ar(load('qdbest', 0))}</small></button>
      ${getDailyLeaks().length ? `<button onclick="start(getDailyLeaks())"><b>تسريبات اليوم</b><small>${ar(leaksCount)} أسئلة</small></button>` : ''}
    </div>
    ${puzzleHtml()}

    <h3 class="sec">تقدّمك</h3>
    ${predictedScoreCardHtml()}
    ${journeyHtml()}
  `);
}

function study(sub) {
  stop();
  if (sub) studyTab = sub;
  const wrongs = wrongIds();
  const due = dueNow();
  const validFlags = flags.filter((id) => getQ(id));

  let bodyHtml = '';
  if (studyTab === 'skills' && !allQuestions().length) {
    bodyHtml = emptyBox();
  } else if (studyTab === 'laws') {
    bodyHtml = lawsHtml();
  } else if (studyTab === 'skills') {
    const activeSkillsCount = SKILLS.filter((sk) => sk.id !== GROUP_SKILL && bySkill(sk.id).length).length;
    bodyHtml = `
      <div class="row">
        <h3>المهارات (${ar(activeSkillsCount)})</h3>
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
      ${groupsHtml()}
    `;
  } else if (studyTab === 'leaks') {
    const ids = getDailyLeaks();
    const qs = ids.map((id) => getQ(id)).filter(Boolean);
    bodyHtml = `
      <div class="box">
        <div class="row">
          <h3>تسريبات اليوم</h3>
          <span class="badge easy">${ar(qs.length)} سؤال</span>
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
        Object.keys(mistakeCounts).some((id) => getQ(id) && mistakeCounts[id] > 1)
          ? `<div class="box row"><div><b>أسئلة تتكرر غلطتك فيها</b><br><small>غلطت فيها مرتين أو أكثر</small></div>
          <button onclick="start(repeatedIds())">حلّها</button></div>`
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
      ${getDailyLeaks().length ? `<button class="${studyTab === 'leaks' ? 'on' : ''}" onclick="study('leaks')">التسريبات</button>` : ''}
      <button class="${studyTab === 'laws' ? 'on' : ''}" onclick="study('laws')">القوانين</button>
      <button class="${studyTab === 'mistakes' ? 'on' : ''}" onclick="study('mistakes')">أخطائي</button>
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

const repeatedIds = () =>
  Object.keys(mistakeCounts)
    .filter((id) => getQ(id) && mistakeCounts[id] > 1)
    .sort((a, b) => mistakeCounts[b] - mistakeCounts[a])
    .slice(0, 20);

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
  const skLabel = skillName(q);
  if (typeof setLiveActivity === 'function') {
    setLiveActivity(examCfg ? 'في اختبار محاكي' : `يتدرّب · ${skLabel}`);
  }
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
        <small>${examCfg && examCfg.totalSections > 1 ? `القسم ${ar(examCfg.section)}/${ar(examCfg.totalSections)} · ` : ''}${skLabel}</small>
        <span class="badge ${q.diff}">${DIFF_LABEL[q.diff] || 'متوسط'}</span>
        ${examCfg ? `<small id="qt" class="badge">${ar(qEl)} ث</small>` : ''}
      </div>
      ${end ? `<b id="t" class="${warnClass}">${leftStr()}</b>` : `<small>${ar(idx + 1)} من ${ar(list.length)}</small>`}
    </div>
    ${examCfg ? `<div id="qnudge" class="q-nudge" style="display:${qEl >= 75 ? 'flex' : 'none'}"><span>تجاوزت ٧٥ ثانية في هذا السؤال — يُفضّل تمييزه والانتقال للتالي</span><button style="min-height:30px;padding:2px 10px;font-size:12px" onclick="flag('${q.id}')">تمييز</button></div>` : ''}
    ${confirmQuit ? `<div class="box hint row fade-in"><span>هل تريد الخروج من الاختبار؟</span><div class="row"><button class="main" onclick="quit()">نعم، اخرج</button><button onclick="confirmQuit=false;ask()">إلغاء</button></div></div>` : ''}
    <div class="box q-card">
      ${q.diagram && q.diagram.type === 'img' ? '' : formatQuestionHtml(q.q)}
      ${renderDiagram(q.diagram)}
    </div>
    <div class="opts ${q.opts.every((o) => o.length <= 14) ? 'two' : ''}">${renderOpts(q, p, reveal, quiet || !answered, elims[idx])}</div>
    <div class="q-tools">
      ${quiet || answered ? '' : `<button onclick="help()">${step ? 'اعرض الحل' : 'أريد تلميحًا'}</button>`}
      ${quiet && answered ? `<button onclick="clearPick()">إلغاء الاختيار</button>` : ''}
      <button class="${scratchOpen ? 'on' : ''}" onclick="toggleScratch()">${scratchOpen ? 'إخفاء المسودة' : 'مسودة حل'}</button>
      <button class="${flags.includes(q.id) ? 'on' : ''}" onclick="flag('${q.id}')">${flags.includes(q.id) ? 'تم تمييز السؤال' : 'تمييز السؤال'}</button>
      <button onclick="report_('${q.id}')">بلّغ عن غلط</button>
    </div>
    ${!quiet && step && !reveal ? `<div class="box hint fade-in"><b>تلميح:</b> ${sk.tip}</div>` : ''}
    ${reveal ? mascotReaction(p === q.ans) : ''}
    ${reveal ? `<div class="box hint fade-in"><b>${p === q.ans ? 'إجابة صحيحة' : p < 0 ? 'هذا هو الحل' : 'إجابة خاطئة'}</b><br>${solutionHtml(q)}</div>` : ''}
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
  document.querySelectorAll('.q-card, .opts').forEach((el) => el.classList.add('slide'));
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
    if (n === q.ans) butterBurst();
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
  if (list[idx] && idx < list.length - 1) sendEvent('quit', list[idx]);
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

  const weakSkills = [...new Set(res.filter((r) => !r.ok).map((r) => skillName(r.q)))];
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

  if (res.length && totalOk / res.length >= 0.6) setTimeout(butterBurst, 300);

  // تحليل تغيير الإجابة
  let chRightToWrong = 0;
  let chWrongToRight = 0;
  changes.forEach((c) => {
    const q = getQ(c.id);
    if (!q) return;
    if (c.from === q.ans && c.to !== q.ans) chRightToWrong++;
    else if (c.from !== q.ans && c.to === q.ans) chWrongToRight++;
  });

  const bySk = {};
  res.forEach((x) => {
    const name = x.q.group ? 'أقسام المذكرات' : skillName(x.q);
    bySk[name] = bySk[name] || { ok: 0, n: 0 };
    bySk[name].n++;
    if (x.ok) bySk[name].ok++;
  });
  const levels = Object.entries(bySk).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n);
  const levelHtml = `<div class="box"><h3>مستواك في كل مهارة</h3>
    ${levels.map(([n, v]) => `<div class="row"><b>${n}</b><small>${ar(v.ok)} من ${ar(v.n)}</small></div><div class="bar"><div style="width:${(v.ok / v.n) * 100}%"></div></div>`).join('')}
    ${levels.length && levels[0][1].ok < levels[0][1].n ? `<p><b>ذاكر أول: ${levels[0][0]}</b></p>` : ''}
    <button onclick="shareResult(${totalOk}, ${res.length})">شارك نتيجتك</button></div>`;

  show(`<div class="narrow">
    <div class="hero">
      <div class="stars" role="img" aria-label="تقييم النتيجة">${[0.01, 0.6, 0.85].map((t) => `<span class="${res.length && totalOk / res.length >= t ? 'on' : ''}">★</span>`).join('')}</div>
      <h1>${ar(totalOk)} من ${ar(res.length)}</h1>
      ${weakSkills.length ? 'تحتاج مراجعة: ' + weakSkills.slice(0, 3).join('، ') + (weakSkills.length > 3 ? ` و${ar(weakSkills.length - 3)} غيرها` : '') : 'كل إجاباتك صحيحة!'}
    </div>

    ${fc ? `<div class="box hint">
      <h3>مقارنة التحدي مع ${fc.name}</h3>
      <div class="stats-grid" style="margin-top:10px">
        <div class="stat-card"><b>${ar(totalOk)} / ${ar(res.length)}</b><small>نتيجتك (${avgSec ? ar(avgSec) + ' ث/س' : '—'})</small></div>
        <div class="stat-card"><b>${ar(fc.score)} / ${ar(fc.total)}</b><small>نتيجة ${fc.name} (${fc.avgSec ? ar(fc.avgSec) + ' ث/س' : '—'})</small></div>
      </div>
    </div>` : ''}

    ${retryIds.length ? `<div class="box hint">
      <h3>خلاصة الاختبار</h3>
      ${levels.length && levels[0][1].ok < levels[0][1].n ? `<p>أضعف مهارة: <b>${levels[0][0]}</b></p>` : ''}
      ${res.some((r) => r.sec > 60) ? `<p>أسئلة أخذت وقت طويل: ${res.map((r, n) => (r.sec > 60 ? `سؤال ${ar(n + 1)} (${ar(r.sec)} ث)` : '')).filter(Boolean).join('، ')}</p>` : ''}
      <button class="main" onclick="start(${JSON.stringify(retryIds).replace(/"/g, "'")})">تدرّب على هذي (${ar(retryIds.length)})</button>
    </div>` : ''}

    ${levelHtml}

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
    <button onclick="document.querySelectorAll('details.ok').forEach((d) => (d.hidden = !d.hidden))">أغلاطي فقط / الكل</button>
    ${res
      .map(
        (r, n) => `<details class="box ${r.ok ? 'ok' : 'no'}">
        <summary>
          ${r.ok ? '✓' : '✗'} سؤال ${ar(n + 1)} · ${skillName(r.q)}
          ${r.sec ? ` · ${ar(r.sec)} ث` : ''}
          ${r.ok && r.sec > 60 ? '<span class="badge slow">صحيح · بطيء</span>' : ''}
          ${r.p === undefined ? ' · لم تجب' : ''}
        </summary>
        <h2>${formatQuestionHtml(r.q.q)}</h2>
        ${renderDiagram(r.q.diagram)}
        <div class="narrow">
          ${renderOpts(r.q, r.p, true, false)}
          <div>${solutionHtml(r.q)}</div>
        </div>
      </details>`
      )
      .join('')}
    ${inside ? `<button class="main" onclick="mistakes()">حل أخطائي من جديد</button>` : `<a class="btn" href="#login">ادخل وكمّل باقي الأسئلة</a>`}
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
  if (!allQuestions().length) return show(emptyBox());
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
    user,
    examHistory,
    mistakeCounts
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
      // إزالة أي وسوم HTML من ملف النسخة
      const data = JSON.parse(reader.result, (k, v) => (typeof v === 'string' ? v.replace(/[<>]/g, '') : v));
      if (data.user) data.user = { name: clean(data.user.name), email: clean(data.user.email) };
      if (data.done) { done = data.done; put('qd2', done); }
      if (data.rev) { rev = data.rev; put('qdrev', rev); }
      if (data.log) { log = data.log; put('qdlog', log); }
      if (data.flags) { flags = data.flags; put('qdflag', flags); }
      if (data.examDay !== undefined) { examDay = data.examDay; put('qdexam', examDay); }
      if (data.mine) { mine = data.mine; put('qdmine', mine); }
      if (data.times) { times = data.times; put('qdtime', times); }
      purgeRemoved();
      if (data.examHistory) { examHistory = data.examHistory; put('qdhistory', examHistory); }
      if (data.mistakeCounts) { mistakeCounts = data.mistakeCounts; put('qd_mcounts', mistakeCounts); }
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
  const customLeaks = allQuestions()
    .filter((q) => q.skill === 9 || q.isLeak)
    .map((q) => q.id)
    .reverse();
  return [...new Set(customLeaks)];
}

function computeCurrentSkillAcc() {
  const out = {};
  const cats = {};
  Object.keys(done).forEach((id) => {
    const q = getQ(id);
    if (!q) return;
    const cat = getMistakeCategory(q);
    cats[cat] = cats[cat] || { ok: 0, total: 0 };
    cats[cat].total++;
    if (done[id] === 1) cats[cat].ok++;
  });
  Object.keys(cats).forEach((cat) => {
    if (cats[cat].total >= 2) out[cat] = Math.round((cats[cat].ok / cats[cat].total) * 100);
  });
  return out;
}

function recordWeeklySnapshot() {
  const solved = Object.keys(done).length;
  if (!solved) return;
  const correct = Object.values(done).filter((v) => v === 1).length;
  const acc = Math.round((correct / solved) * 100);
  const tVals = Object.values(times);
  const avgSec = tVals.length ? Math.round(tVals.reduce((a, b) => a + b, 0) / tVals.length) : 0;
  const snaps = load('qd_snapshots', []);
  const d = today();
  const entry = { date: d, acc, avgSec, solved, skillAcc: computeCurrentSkillAcc() };
  const idx = snaps.findIndex((s) => s.date === d);
  if (idx >= 0) snaps[idx] = entry;
  else snaps.push(entry);
  snaps.sort((a, b) => a.date.localeCompare(b.date));
  put('qd_snapshots', snaps.slice(-30));
}

function computePredictedScore() {
  const ids = Object.keys(done);
  if (ids.length < 5) return null;
  const weights = { easy: 1, medium: 1.35, hard: 1.75 };
  let wOk = 0;
  let wTotal = 0;
  ids.forEach((id) => {
    const q = getQ(id);
    const w = weights[(q && q.diff) || 'medium'] || 1.35;
    wTotal += w;
    if (done[id] === 1) wOk += w;
  });
  const weightedAcc = wTotal ? (wOk / wTotal) * 100 : 0;

  const tVals = Object.values(times);
  const avgSec = tVals.length ? Math.round(tVals.reduce((a, b) => a + b, 0) / tVals.length) : 0;
  let speedAdj = 0;
  if (avgSec > 0) {
    if (avgSec <= 45) speedAdj = 4;
    else if (avgSec <= 60) speedAdj = 2;
    else if (avgSec > 80) speedAdj = -3;
  }

  let base = weightedAcc;
  let stabilityText = 'تحتاج اختبارات محاكية';
  if (examHistory.length > 0) {
    const recentExams = examHistory.slice(0, 5);
    const examAvg = recentExams.reduce((a, b) => a + b.pct, 0) / recentExams.length;
    base = weightedAcc * 0.65 + examAvg * 0.35;
    if (recentExams.length >= 2) {
      const minP = Math.min(...recentExams.map((x) => x.pct));
      const maxP = Math.max(...recentExams.map((x) => x.pct));
      if (maxP - minP <= 12) {
        speedAdj += 2;
        stabilityText = 'ثبات ممتاز';
      } else {
        stabilityText = 'تذبذب بسيط';
      }
    } else {
      stabilityText = 'اختبار واحد مسجل';
    }
  }

  const score = Math.max(40, Math.min(100, Math.round(base + speedAdj)));
  const milestones = [70, 80, 85, 90, 95, 100];
  const nextTarget = milestones.find((m) => m > score) || 100;
  const diffToTarget = Math.max(0, nextTarget - score);

  return {
    score,
    weightedAcc: Math.round(weightedAcc),
    avgSec,
    stabilityText,
    nextTarget,
    diffToTarget,
    solved: ids.length
  };
}

function predictedScoreCardHtml() {
  const pred = computePredictedScore();
  if (!pred) {
    return `<div class="box">
      <div class="row">
        <h3>توقّع درجتك في قياس</h3>
        <span class="badge">قيد الحساب</span>
      </div>
      <small>حل ${ar(Math.max(1, 5 - Object.keys(done).length))} أسئلة إضافية ليظهر توقع درجتك الموزون حسب الصعوبة والسرعة.</small>
    </div>`;
  }
  return `<div class="box">
    <div class="row">
      <div>
        <h3>توقّع درجتك في قياس</h3>
        <small>${pred.diffToTarget > 0 ? `ناقصك تقريبًا ${ar(pred.diffToTarget)} نقاط للوصول إلى +${ar(pred.nextTarget)}` : 'أداء استثنائي في أعلى نطاق!'}</small>
      </div>
      <div style="text-align:center">
        <b style="font-size:28px;color:var(--pri)">${ar(pred.score)}</b><small> / ١٠٠</small>
      </div>
    </div>
    <div class="bar" style="margin:10px 0"><div style="width:${pred.score}%"></div></div>
    <div class="row">
      <small>الدقة الموزونة: <b>${ar(pred.weightedAcc)}٪</b></small>
      <small>السرعة: <b>${pred.avgSec ? ar(pred.avgSec) + ' ث' : '—'}</b></small>
      <small>الثبات: <b>${pred.stabilityText}</b></small>
    </div>
  </div>`;
}

function weeklyComparisonHtml() {
  recordWeeklySnapshot();
  const snaps = load('qd_snapshots', []);
  const d = today();
  const targetWeekAgo = later(-7);
  const pastSnaps = snaps.filter((s) => s.date < d);
  if (!pastSnaps.length) {
    return `<div class="box">
      <h3>مقارنة أدائك مع نفسك (قبل أسبوع vs اليوم)</h3>
      <small>تم حفظ نقطة البداية لليوم. مع استمرار تدريبك ستظهر هنا مقارنة سرعتك ودقتك أسبوعيًا تلقائيًا.</small>
    </div>`;
  }
  // أقرب لقطة إلى قبل ٧ أيام
  const baseline = pastSnaps.reduce((best, cur) =>
    Math.abs(Date.parse(cur.date) - Date.parse(targetWeekAgo)) < Math.abs(Date.parse(best.date) - Date.parse(targetWeekAgo)) ? cur : best
  );

  const curSolved = Object.keys(done).length;
  const curCorrect = Object.values(done).filter((v) => v === 1).length;
  const curAcc = curSolved ? Math.round((curCorrect / curSolved) * 100) : 0;
  const tVals = Object.values(times);
  const curAvgSec = tVals.length ? Math.round(tVals.reduce((a, b) => a + b, 0) / tVals.length) : 0;
  const curSkills = computeCurrentSkillAcc();

  let speedLine = '';
  if (baseline.avgSec > 0 && curAvgSec > 0) {
    const pct = Math.round(((baseline.avgSec - curAvgSec) / baseline.avgSec) * 100);
    const label = pct > 0 ? `<span class="badge easy">تحسن ${ar(pct)}٪</span>` : pct < 0 ? `<span class="badge hard">أبطأ ${ar(Math.abs(pct))}٪</span>` : '<span class="badge">نفس السرعة</span>';
    speedLine = `<div class="setting-row"><div><b>سرعتك في السؤال</b><br><small>${ar(baseline.avgSec)} ث ← ${ar(curAvgSec)} ث</small></div>${label}</div>`;
  }

  const accDiff = curAcc - baseline.acc;
  const accBadge = accDiff > 0 ? `<span class="badge easy">+${ar(accDiff)}٪</span>` : accDiff < 0 ? `<span class="badge hard">${ar(accDiff)}٪</span>` : '<span class="badge">ثابت</span>';
  const accLine = `<div class="setting-row"><div><b>دقتك العامة</b><br><small>${ar(baseline.acc)}٪ ← ${ar(curAcc)}٪</small></div>${accBadge}</div>`;

  // مقارنة المهارات المشتركة (نختار أكثر مهارة تغيرًا مثل الهندسة وغيرها)
  const skillChanges = Object.keys(curSkills)
    .filter((k) => baseline.skillAcc && k in baseline.skillAcc)
    .map((k) => ({ name: k, oldV: baseline.skillAcc[k], newV: curSkills[k], diff: curSkills[k] - baseline.skillAcc[k] }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const skillLines = skillChanges
    .slice(0, 3)
    .map((s) => {
      const bdg = s.diff > 0 ? `<span class="badge easy">+${ar(s.diff)}٪</span>` : s.diff < 0 ? `<span class="badge hard">${ar(s.diff)}٪</span>` : '<span class="badge">ثابت</span>';
      return `<div class="setting-row"><div><b>دقتك في ${s.name}</b><br><small>${ar(s.oldV)}٪ ← ${ar(s.newV)}٪</small></div>${bdg}</div>`;
    })
    .join('');

  return `<div class="box">
    <div class="row">
      <h3>مقارنة أدائك مع نفسك</h3>
      <small>مقارنة بيوم ${baseline.date}</small>
    </div>
    ${speedLine}
    ${accLine}
    ${skillLines}
  </div>`;
}

let editAvatar = null;
function editProfileCardHtml() {
  const curName = (user && user.name) || '';
  const curBio = (user && user.bio) || '';
  const curAv = editAvatar || (user && user.avatar) || 'av1';
  return `<div class="box">
    <h3>تعديل البروفايل</h3>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px">
      <div>
        <small style="display:block;margin-bottom:6px">اختر أيقونتك</small>
        <div class="avatar-grid">
          ${AVATARS.map(([id, label]) => `<button type="button" class="avatar-pick ${curAv === id ? 'on' : ''}" onclick="editAvatar='${id}';profile()">${avatarSvg(id, 34)}<span>${label}</span></button>`).join('')}
        </div>
      </div>
      <label>الاسم<input id="prof-name" maxlength="40" value="${clean(curName)}" placeholder="اسمك الذي يظهر في الليدر بورد"></label>
      <label>هدفك / نبذة قصيرة<input id="prof-bio" maxlength="100" value="${clean(curBio)}" placeholder="مثال: هدفي +٩٥ في القدرات"></label>
      <button class="main" onclick="saveMyProfile('${curAv}')">حفظ التعديلات</button>
    </div>
  </div>`;
}

async function saveMyProfile(av) {
  const name = (document.getElementById('prof-name').value || '').trim();
  const bio = (document.getElementById('prof-bio').value || '').trim();
  try {
    if (typeof updateMyProfile === 'function') {
      await updateMyProfile(name, av, bio);
    } else {
      if (name.length < 2) return toast('اكتب اسمًا لا يقل عن حرفين.');
      user = { ...(user || {}), name: clean(name), avatar: av, bio: clean(bio) };
      put('qduser', user);
    }
    editAvatar = null;
    toast('تم تحديث بيانات البروفايل بنجاح!');
    profile();
  } catch (e) {
    toast(e.message || 'تعذر حفظ التعديلات.');
  }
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

    ${predictedScoreCardHtml()}
    ${weeklyComparisonHtml()}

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

    ${syncHtml()}
    ${editProfileCardHtml()}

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
          <b>موعد اختبارك</b>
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
      </div>
    </div>
  `);
}

function mistakes() { open_('study', 'mistakes'); }
function leaks() { open_('study', 'leaks'); }
function progress() { open_('profile'); }
function account() { open_('profile'); }

function community(sub) {
  stop();
  if (typeof setLiveActivity === 'function') setLiveActivity('يتصفح المجتمع');
  if (sub) communityTab = sub;
  if (!sb || typeof account_ === 'undefined' || !account_) {
    show(`<div class="box narrow">
      <h3>المجتمع والليدر بورد</h3>
      <p>سجّل الدخول بحسابك لتظهر في الليدر بورد اليومي، وتحفظ الستريك أونلاين، وتذاكر مع أصدقائك في جروبات مباشرة.</p>
      <a class="btn main" href="#login">تسجيل الدخول</a>
    </div>`);
    return;
  }
  show(`
    <div class="seg-tabs">
      <button class="${communityTab === 'leaderboard' ? 'on' : ''}" onclick="currentGroupId=null;community('leaderboard')">الليدر بورد</button>
      <button class="${communityTab === 'groups' ? 'on' : ''}" onclick="community('groups')">جروباتي (YPT)</button>
    </div>
    <div id="comm-body"><div class="box"><small>جاري التحميل...</small></div></div>
  `);
  if (communityTab === 'leaderboard') loadLeaderboardView();
  else if (currentGroupId) openGroupView(currentGroupId);
  else loadGroupsListView();
}

// رسالة مفهومة بدل خطأ قاعدة البيانات الخام
function communityError(e) {
  if (['PGRST202', 'PGRST205', '42883', '42P01'].includes(e?.code)) return 'ميزة المجتمع لم تكتمل إعداداتها في قاعدة البيانات.';
  return e?.message || 'تحقق من الإنترنت وحاول مرة أخرى.';
}

async function loadLeaderboardView() {
  const box = document.getElementById('comm-body');
  if (!box) return;
  try {
    const mode = lbMode;
    const data = await fetchLeaderboard(mode);
    // المستخدم غيّر التبويب أثناء التحميل
    if (!data || !box.isConnected || communityTab !== 'leaderboard' || mode !== lbMode) return;
    const top = data.top || [];
    const me = data.me;
    const nextScore = data.next_score;
    const unit = lbMode === 'streak' ? 'يوم' : 'صح';

    let motivation = '';
    if (me) {
      const need = nextScore !== null && nextScore !== undefined ? Math.max(1, nextScore - me.score + 1) : 0;
      motivation = `<div class="box hint row">
        <div>
          <b>ترتيبك الحالي: المركز ${ar(me.rank)}</b>
          <br><small>${me.rank === 1 ? 'أنت في الصدارة حاليًا! حافظ على تقدمك.' : `حل ${ar(need)} ${lbMode === 'streak' ? 'أيام' : 'أسئلة صح'} لتتقدم للمركز ${ar(me.rank - 1)}`}</small>
        </div>
        <span class="badge easy">${ar(me.score)} ${unit}</span>
      </div>`;
    }

    box.innerHTML = `
      <div class="filters">
        <button class="chip ${lbMode === 'today' ? 'on' : ''}" onclick="lbMode='today';loadLeaderboardView()">اليوم</button>
        <button class="chip ${lbMode === 'week' ? 'on' : ''}" onclick="lbMode='week';loadLeaderboardView()">هذا الأسبوع</button>
        <button class="chip ${lbMode === 'streak' ? 'on' : ''}" onclick="lbMode='streak';loadLeaderboardView()">أطول ستريك</button>
      </div>
      <div class="box" style="padding:0;overflow:hidden">
        ${
          top.length
            ? top
                .map(
                  (r) => `<div class="lb-row ${r.is_me ? 'me' : ''}">
                  <div class="row">
                    <span class="lb-rank ${r.rank <= 3 ? 'r' + r.rank : ''}">${ar(r.rank)}</span>
                    ${avatarSvg(r.avatar || 'av1', 34)}
                    <div>
                      <b>${clean(r.name)}</b> <small dir="ltr">ZB-${r.student_no || '—'}</small>
                      ${r.streak > 0 ? `<br><small>ستريك: ${ar(r.streak)} يوم</small>` : ''}
                    </div>
                  </div>
                  <b>${ar(r.score)} <small>${unit}</small></b>
                </div>`
                )
                .join('')
            : '<div style="padding:18px"><small>لا توجد نتائج مسجلة بعد.</small></div>'
        }
      </div>
      ${motivation}
    `;
  } catch (e) {
    console.error(e);
    box.innerHTML = `<div class="box"><small>تعذر تحميل الليدر بورد: ${communityError(e)}</small></div>`;
  }
}

async function loadGroupsListView() {
  const box = document.getElementById('comm-body');
  if (!box) return;
  try {
    const groups = await fetchMyGroups();
    if (!box.isConnected || communityTab !== 'groups' || currentGroupId) return;
    box.innerHTML = `
      <div class="cols">
        <div class="box">
          <h3>انضمام بكود دعوة</h3>
          <div class="row" style="margin-top:8px">
            <input id="join-code" placeholder="مثال: A7B9C2" dir="ltr" style="flex:1;text-transform:uppercase">
            <button class="main" onclick="doJoinGroup()">انضمام</button>
          </div>
        </div>
        <div class="box">
          <h3>إنشاء جروب مذاكرة</h3>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
            <input id="grp-name" placeholder="اسم الجروب (مثل: تحدي +٩٥)">
            <div class="row">
              <input id="grp-goal" type="number" min="10" max="5000" value="200" placeholder="الهدف اليومي" style="flex:1">
              <button class="main" onclick="doCreateGroup()">إنشاء</button>
            </div>
          </div>
        </div>
      </div>

      <h3>جروباتي (${ar(groups.length)})</h3>
      ${
        groups.length
          ? `<div class="list">${groups
              .map(
                (g) => `<button onclick="openGroupView('${g.id}')">
                <span class="row">
                  <b>${clean(g.name)}</b>
                  <small>كود: <span dir="ltr">${clean(g.invite_code)}</span> · هدف اليوم: ${ar(g.daily_goal)}</small>
                </span>
              </button>`
              )
              .join('')}</div>`
          : '<div class="box"><small>لم تنضم لأي جروب بعد. أنشئ جروبًا وادعُ أصدقاءك للمذاكرة معًا!</small></div>'
      }
    `;
  } catch (e) {
    console.error(e);
    box.innerHTML = `<div class="box"><small>تعذر تحميل الجروبات: ${communityError(e)}</small></div>`;
  }
}

async function doCreateGroup() {
  const name = (document.getElementById('grp-name').value || '').trim();
  const goal = +(document.getElementById('grp-goal').value || 200);
  if (name.length < 2) return toast('اكتب اسم الجروب (حرفين على الأقل).');
  try {
    const res = await createGroup(name, '', goal);
    toast(`تم إنشاء الجروب! كود الدعوة: ${res.invite_code}`);
    openGroupView(res.id);
  } catch (e) {
    toast(communityError(e));
  }
}

async function doJoinGroup() {
  const code = (document.getElementById('join-code').value || '').trim();
  if (!code) return toast('أدخل كود الجروب.');
  try {
    const res = await joinGroupByCode(code);
    toast(`انضممت إلى جروب «${res.name}»`);
    openGroupView(res.id);
  } catch (e) {
    toast(e.message || 'كود الجروب غير صحيح.');
  }
}

function copyGroupCode(code) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(code).then(() => toast('تم نسخ كود الجروب: ' + code));
  } else {
    prompt('انسخ كود الجروب:', code);
  }
}

async function openGroupView(groupId) {
  currentGroupId = groupId;
  const box = document.getElementById('comm-body');
  if (!box) return;
  try {
    const data = await fetchGroupDetails(groupId);
    if (!box.isConnected || communityTab !== 'groups' || currentGroupId !== groupId) return;
    const g = data.group;
    // الأكثر حلًا اليوم أولًا، ثم الأطول ستريك
    const members = [...(data.members || [])].sort((a, b) => b.today_correct - a.today_correct || b.streak_days - a.streak_days);
    const totalToday = data.total_today || 0;
    const pct = Math.min(100, Math.round((totalToday / (g.daily_goal || 100)) * 100));

    const renderMembers = (pMap) => {
      const el = document.getElementById('grp-members');
      if (!el) return;
      el.innerHTML = members
        .map((m) => {
          const live = pMap[m.user_id];
          let dotClass = 'off';
          let statusTxt = m.active_today ? 'نشط اليوم · غير متصل الآن' : 'لم يحل اليوم بعد';
          if (live) {
            const act = live.activity || 'متصل';
            dotClass = act.includes('اختبار') ? 'exam' : 'live';
            const mins = Math.max(1, Math.floor((Date.now() - (live.since || Date.now())) / 60000));
            statusTxt = `${clean(act)} (منذ ${ar(mins)} د)`;
          }
          return `<div class="lb-row ${m.is_me ? 'me' : ''}">
            <div class="row">
              <span class="dot ${dotClass}"></span>
              ${avatarSvg(m.avatar || 'av1', 34)}
              <div>
                <b>${clean(m.name)}</b> <small dir="ltr">ZB-${m.student_no || '—'}</small>
                <br><small>${statusTxt}</small>
              </div>
            </div>
            <div class="row">
              <div style="text-align:left">
                <b>${ar(m.today_correct)} صح</b>
                ${m.streak_days > 0 ? `<br><small>ستريك ${ar(m.streak_days)} يوم</small>` : ''}
              </div>
              ${!m.is_me && !m.active_today ? `<button style="min-height:32px;padding:3px 10px;font-size:12px" onclick="doNudge('${g.id}','${m.user_id}')">تشجيع</button>` : ''}
            </div>
          </div>`;
        })
        .join('');
    };

    box.innerHTML = `
      <div class="row">
        <button onclick="currentGroupId=null;loadGroupsListView()">كل الجروبات</button>
        <button class="invite-pill" onclick="copyGroupCode('${clean(g.invite_code)}')">كود الدعوة: <span dir="ltr">${clean(g.invite_code)}</span> (نسخ)</button>
      </div>
      <div class="box">
        <div class="row">
          <h3>${clean(g.name)}</h3>
          <small>${ar(members.length)} أعضاء</small>
        </div>
        <div style="margin-top:10px">هدف الجروب اليوم: <b>${ar(totalToday)}</b> من <b>${ar(g.daily_goal)}</b> سؤال صح (${ar(pct)}٪)</div>
        <div class="bar"><div style="width:${pct}%"></div></div>
      </div>
      <div class="box" style="padding:0;overflow:hidden" id="grp-members"></div>
      <button onclick="doLeaveGroup('${g.id}')">مغادرة الجروب</button>
    `;

    renderMembers(typeof activePresenceMap !== 'undefined' ? activePresenceMap : {});
    if (typeof joinGroupPresence === 'function') {
      joinGroupPresence(groupId, (pMap) => renderMembers(pMap));
    }
  } catch (e) {
    toast(communityError(e));
    currentGroupId = null;
    loadGroupsListView();
  }
}

async function doNudge(groupId, toUserId) {
  try {
    await sendNudge(groupId, toUserId);
    toast('تم إرسال التشجيع لصديقك!');
  } catch (e) {
    toast(e.message || 'تعذر إرسال التشجيع.');
  }
}

async function doLeaveGroup(groupId) {
  if (!confirm('هل تريد مغادرة هذا الجروب؟')) return;
  try {
    await leaveGroup(groupId);
  } catch (e) {
    return toast(communityError(e));
  }
  if (typeof leaveGroupPresence === 'function') leaveGroupPresence();
  currentGroupId = null;
  toast('غادرت الجروب.');
  loadGroupsListView();
}

function open_(f, sub) {
  tab = f;
  if (f === 'study') return study(sub);
  if (f === 'community') return community(sub);
  if (typeof setLiveActivity === 'function' && !list.length) setLiveActivity('متصل');
  ({
    dash,
    study,
    exam: intro,
    community,
    profile
  })[f]();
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

function safeName(raw) {
  try {
    return clean(decodeURIComponent(raw || '')) || 'صديقك';
  } catch (e) {
    return 'صديقك';
  }
}

function showFriendChallenge(payload) {
  const parts = payload.split('|');
  const ids = (parts[0] || '').split(',').filter((id) => getQ(id));
  if (!ids.length) return routeHome();
  const fc = {
    ids,
    name: safeName(parts[1]),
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
  const grad = (id, a, b) => `<radialGradient id="${id}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;
  // جسم على شكل قطرة زبدة طرية
  const body = 'M80 44C112 46 132 78 134 116C138 130 148 150 136 164C128 172 122 164 114 172C104 184 92 172 80 176C66 182 56 170 46 172C34 176 20 166 25 150C28 138 26 130 28 116C32 76 50 46 80 44Z';
  const limbs = `<path d="M62 172v18M98 172v18" stroke="#E5A93A" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="57" cy="194" rx="16" ry="8" fill="url(#shoe)"/><ellipse cx="103" cy="194" rx="16" ry="8" fill="url(#shoe)"/>
    <path d="M31 126Q10 122 12 100M129 126Q146 138 144 152" fill="none" stroke="#F2BD45" stroke-width="10" stroke-linecap="round"/>
    <circle cx="12" cy="98" r="9" fill="url(#butter)"/><circle cx="144" cy="153" r="9" fill="url(#butter)"/>`;
  const eye = (x) => `<ellipse cx="${x}" cy="102" rx="9" ry="12" fill="#2B1A0E"/><circle cx="${x + 3}" cy="97" r="3.8" fill="#fff"/><circle cx="${x - 3}" cy="108" r="1.6" fill="#fff"/>`;
  const face = `${eye(63)}${eye(97)}
    <circle cx="47" cy="121" r="8" fill="#F0785A" opacity=".45"/><circle cx="113" cy="121" r="8" fill="#F0785A" opacity=".45"/>
    <path d="M66 122Q80 146 94 122Z" fill="#7A2620" stroke="#7A2620" stroke-width="3" stroke-linejoin="round"/>
    <path d="M73 133Q80 129 87 133Q80 140 73 133Z" fill="#F07A72"/>`;
  const shine = '<ellipse cx="44" cy="143" rx="5" ry="14" fill="#fff" opacity=".5" transform="rotate(18 44 143)"/>';
  const cloth = 'M80 26C42 26 26 56 25 92C23 120 14 140 10 154Q30 164 46 148L45 92L115 92L114 148Q130 164 150 154C146 140 137 120 135 92C134 56 118 26 80 26Z';
  return `<div class="hero-chars" aria-hidden="true">
    <svg viewBox="0 0 160 210">
      <defs>
        ${grad('butter', '#FFF0A8', '#EDB032')}
        ${grad('shoe', '#FFFFFF', '#BFC8C6')}
        <pattern id="check" width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="#FBF7F2"/><path d="M0 0h5v5H0zM5 5h5v5H5z" fill="#C4262E"/>
        </pattern>
      </defs>
      <ellipse cx="80" cy="202" rx="52" ry="6" fill="#000" opacity=".18"/>
      ${limbs}
      <path d="${cloth}" fill="url(#check)"/>
      <path d="${body}" fill="url(#butter)"/>
      ${shine}${face}
      <path d="M36 86Q38 38 80 38Q122 38 124 86Q104 68 80 70Q56 68 36 86Z" fill="url(#check)"/>
      <path d="M39 61Q80 37 121 61M37 70Q80 47 123 70" fill="none" stroke="#17120F" stroke-width="7" stroke-linecap="round"/>
    </svg>
    <svg viewBox="0 0 160 210">
      <defs>${grad('scarf', '#4FB3A5', '#135E57')}</defs>
      <ellipse cx="80" cy="202" rx="52" ry="6" fill="#000" opacity=".18"/>
      ${limbs}
      <path d="M80 24C36 24 20 62 21 100C22 134 14 154 24 166Q80 196 136 166C146 154 138 134 139 100C140 62 124 24 80 24Z" fill="url(#scarf)"/>
      <path d="${body}" fill="url(#butter)" transform="translate(12 18) scale(.85)"/>
      ${face}
      <path d="M53 94l-7-4M107 94l7-4" stroke="#2B1A0E" stroke-width="3" stroke-linecap="round"/>
      <path d="M37 98Q36 46 80 46Q124 46 123 98Q110 68 80 68Q50 68 37 98Z" fill="url(#scarf)"/>
      <path d="M40 142Q80 164 120 142Q118 176 80 178Q42 176 40 142Z" fill="url(#scarf)"/>
    </svg>
  </div>`;
}

function shareResult(ok, total) {
  const c = document.createElement('canvas');
  c.width = c.height = 1080;
  const x = c.getContext('2d');
  x.fillStyle = '#2B1E12'; x.fillRect(0, 0, 1080, 1080);
  x.textAlign = 'center'; x.direction = 'rtl';
  const line = (t, y, size, color) => { x.fillStyle = color; x.font = `700 ${size}px 'Readex Pro', sans-serif`; x.fillText(t, 540, y); };
  line('الزبده', 220, 110, '#F4B41A');
  line('نتيجتي في القدرات الكمي', 420, 54, '#FFF9EC');
  line(`${ar(ok)} من ${ar(total)}`, 660, 170, '#FFE680');
  line('تقدر تغلبني؟', 870, 64, '#FFF9EC');
  c.toBlob((b) => {
    const file = new File([b], 'zubda-result.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = file.name; a.click();
  });
}

function puzzleQ() {
  const pool = BASE_QUESTIONS.filter((q) => !q.diagram);
  return pool[Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / DAY) % pool.length];
}
function sharePuzzle() {
  const q = puzzleQ();
  const text = `لغز اليوم من الزبده 🧈\n${q.q}\n${q.opts.map((o, i) => `${LETTERS[i]}) ${o}`).join('\n')}`;
  const url = location.href.split('#')[0];
  window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, '_blank');
}
const puzzleHtml = () => !puzzleQ() ? '' : `<div class="box row"><div><b>لغز اليوم</b><br><small>سؤال جديد كل يوم</small></div>
  <div class="row"><button class="main" onclick="start([puzzleQ().id])">حلّه</button><button onclick="sharePuzzle()">شارك على تليجرام</button></div></div>`;

const card = (t, d) => `<div class="box"><h3>${t}</h3><div>${d}</div></div>`;
const plans = () => `<div class="box"><h3>كل شي مجاني حاليًا</h3><p>كل الأسئلة والاختبارات ودفتر الأخطاء متاحة لك.</p><a class="btn" href="#login">ابدأ التدريب</a></div>`;

const PAGES = {
  home: () => `<div class="hero split">
    <div>
      <h1>اعرف وين تغلط في الكمي، وذاكرها</h1>
      <p>تدريب على القدرات بشرح فوري وتقرير لكل مهارة.</p>
      <a class="btn" href="#try">جرّب ١٠ أسئلة مجانًا</a>
      
    </div>
    <div>
      ${heroCharactersSvg()}
      ${BASE_QUESTIONS.length ? `<div class="box" style="margin-top:14px">
        <small>${SKILLS[BASE_QUESTIONS[0].skill].name}</small>
        <h2>${formatQuestionHtml(BASE_QUESTIONS[0].q)}</h2>
        ${renderOpts(BASE_QUESTIONS[0], BASE_QUESTIONS[0].ans, true, false)}
      </div>` : ''}
    </div>
  </div>
  ${puzzleHtml()}
  <h3>المميزات</h3>
  <div class="cols">
    ${card('شرح فوري', 'تلميح ثم حل مختصر لكل سؤال.')}
    ${card('اختبار بمؤقت', '٢٠ سؤالًا مع مسودة حل واستبعاد اختيارات.')}
    ${card('دفتر أخطاء ذكي', 'مراجعة متباعدة (١، ٣، ٧ أيام) لعدم تكرار الخطأ.')}
  </div>
  <h3>كيف تبدأ؟</h3>
  <div class="cols">
    ${card('١. جرّب', 'حل الأسئلة المجانية فورًا.')}
    ${card('٢. تدرّب', 'ركّز على المهارة الأضعف لديك.')}
    ${card('٣. تابع', 'راقب دقتك وسلسلة أيامك.')}
  </div>
  ${plans()}`,

  courses: () => `<h3>تأسيس الكمي: المسار الكامل</h3>
    <div>${ar(allQuestions().length)} سؤالًا مقسمة على ${ar(SKILLS.length)} مهارات أساسية.</div>
    <div class="list">${SKILLS.map((sk) => `<div class="row"><b>${sk.name}</b><small>${ar(bySkill(sk.id).length)} أسئلة</small></div>`).join('')}</div>`,

  prices: () => `<h3>السعر</h3>${plans()}`,

  faq: () => `<h3>الأسئلة الشائعة</h3>
    ${[
      ['هل الموقع مجاني؟', 'إيه، كل شي مجاني حاليًا، وتقدر تجرّب ١٠ أسئلة بدون تسجيل.'],
      ['هل يعمل على الموبايل وبدون إنترنت؟', 'إيه، متجاوب مع الموبايل والكمبيوتر ويمكن تثبيته كتطبيق (PWA).'],
      ['كيف أحافظ على تقدمي لو غيّرت جوالي؟', 'من صفحة «ملفي» تقدر تصدّر نسخة احتياطية وتستعيدها على أي جهاز ثاني.']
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
    <p>لو عندك اقتراح، ملاحظة على سؤال، أو مشكلة تقنية، أرسلها لنا من هنا:</p>
    <input id="cname" placeholder="اسمك">
    <input id="cemail" type="email" placeholder="بريدك الإلكتروني">
    <textarea id="cmsg" placeholder="اكتب رسالتك..."></textarea>
    <button class="main" onclick="sendContact()">إرسال</button>
  </div>`,

  privacy: () => `<div class="box narrow">
    <h3>سياسة الخصوصية</h3>
    <p>نحترم خصوصيتك. تُحفظ بيانات تدريبك على جهازك، وعند تسجيل الدخول تُحفظ أيضًا في حسابك لدى مزود الخدمة السحابية (Supabase). ونسجّل إحصاءات استخدام لتحسين الأسئلة، ويظهر اسمك ونشاطك في لوحة المتصدرين والجروبات.</p>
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

// ضع هنا رابط الاستقبال: https://wa.me/9665XXXXXXXX أو https://t.me/username
const CONTACT_URL = '';
function sendToTeam(text) {
  const copy = () => navigator.clipboard ? navigator.clipboard.writeText(text).then(() => toast('انتسخت الرسالة، أرسلها لمشرف الموقع.'), () => toast('تعذّر النسخ.')) : toast('تعذّر النسخ.');
  if (CONTACT_URL) {
    if (!CONTACT_URL.includes('wa.me') && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    window.open(CONTACT_URL.includes('wa.me') ? `${CONTACT_URL}?text=${encodeURIComponent(text)}` : CONTACT_URL, '_blank');
  } else if (navigator.share) navigator.share({ text }).catch(() => {});
  else copy();
}
function sendContact() {
  const v = (id) => document.getElementById(id).value.trim();
  if (!v('cmsg')) return toast('اكتب رسالتك أول.');
  sendToTeam(`رسالة من موقع الزبده\nالاسم: ${v('cname')}\nالبريد: ${v('cemail')}\n${v('cmsg')}`);
}

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  if (document.querySelector('.q-page')) return;
  const b = document.createElement('button');
  b.className = 'main';
  b.textContent = 'ثبّت الزبده على جوالك';
  b.style.cssText = 'position:fixed;bottom:84px;left:16px;z-index:20';
  b.onclick = () => { installEvt.prompt(); b.remove(); };
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 12000);
});

// تحدي السلسلة: أسئلة نصية متتالية لين أول غلطة
let run = 0, runQ = null, runDeck = [];
function streakGame() {
  stop();
  if (!BASE_QUESTIONS.some((q) => !q.diagram)) return toast('الأسئلة قريبًا.');
  run = 0;
  runDeck = shuffled(BASE_QUESTIONS.filter((q) => !q.diagram));
  streakNext();
}
function streakNext() {
  runQ = runDeck.pop();
  if (!runQ) return streakEnd(true);
  streakDraw();
}
function streakDraw(p) {
  const answered = p !== undefined;
  show(`<div class="narrow">
    <div class="row"><b>السلسلة: ${ar(run)}</b><small>أفضل رقم لك: ${ar(load('qdbest', 0))}</small></div>
    <div class="box q-card">${formatQuestionHtml(runQ.q)}</div>
    <div class="opts">${runQ.opts.map((o, n) => `<button class="opt ${answered ? (n === runQ.ans ? 'ok' : n === p ? 'no' : '') : ''}" ${answered ? 'disabled' : `onclick="streakPick(${n})"`}><b>${LETTERS[n]}</b><span>${formatMath(o)}</span></button>`).join('')}</div>
    ${answered && p !== runQ.ans ? `<div class="box hint">${solutionHtml(runQ)}</div><button class="main" onclick="streakEnd()">شوف نتيجتك</button>` : ''}
    <button onclick="open_('dash')">خروج</button>
  </div>`);
}
function streakPick(n) {
  const ok = n === runQ.ans;
  saveAnswer(runQ.id, ok);
  if (ok) {
    run++;
    if (run > load('qdbest', 0)) put('qdbest', run);
    butterBurst();
    streakNext();
  } else streakDraw(n);
}
function streakEnd(all) {
  show(`<div class="box narrow"><h3>${all ? 'خلّصت كل الأسئلة!' : 'انتهت السلسلة'}</h3>
    <p>جاوبت ${ar(run)} صح ورا بعض. أفضل رقم لك: ${ar(load('qdbest', 0))}</p>
    <button class="main" onclick="streakGame()">مرة ثانية</button><button onclick="open_('dash')">الرئيسية</button></div>`);
}

const LAWS = [
  ['النسب', ['النسبة المئوية = (الجزء ÷ الكل) × ١٠٠', 'نسبة التغير = (الفرق ÷ القيمة الأصلية) × ١٠٠']],
  ['المتوسط والسرعة', ['المتوسط = مجموع القيم ÷ عددها', 'المسافة = السرعة × الزمن']],
  ['الهندسة', ['مساحة المثلث = ½ × القاعدة × الارتفاع', 'مساحة الدائرة = ط × نق²', 'محيط الدائرة = ٢ × ط × نق', 'فيثاغورس: الوتر² = مجموع مربعي الضلعين (مثل ٣، ٤، ٥)', 'مجموع زوايا المضلع = (عدد الأضلاع − ٢) × ١٨٠°']],
  ['الجبر والأعداد', ['س² − ص² = (س − ص)(س + ص)', '(س + ص)² = س² + ٢س ص + ص²', 'مجموع الأعداد من ١ إلى ن = ن(ن + ١) ÷ ٢']],
  ['الساعة', ['الزاوية بين العقربين = الفرق المطلق بين ٣٠ × الساعة و٥٫٥ × الدقيقة، وإذا زادت عن ١٨٠° اطرحها من ٣٦٠°']]
];
const lawsHtml = () => LAWS.map(([t, l]) => `<div class="box"><h3>${t}</h3>${l.map((x) => `<p>${x}</p>`).join('')}</div>`).join('');

function doLogin() {
  const name = (document.getElementById('uname').value || '').trim() || 'متدرب الزبده';
  const email = (document.getElementById('uemail').value || '').trim() || 'student@zubda.local';
  user = { name: clean(name), email: clean(email) };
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
  if (h === 'try' && BASE_QUESTIONS.length) return start(shuffled(BASE_QUESTIONS).slice(0, 10).map((q) => q.id));
  if (h === 'try') return show(emptyBox(), 'try');
  const pg = PAGES[h] ? h : 'home';
  show(PAGES[pg](), pg);
}

// اختصارات لوحة المفاتيح أثناء التدريب/الاختبار
document.addEventListener('keydown', (e) => {
  if (!document.querySelector('.q-page') || e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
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
