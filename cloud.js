// الحسابات ومزامنة التقدم والإحصاءات
const SYNC_KEYS = ['qd2', 'qdrev', 'qdlog', 'qdflag', 'qdexam', 'qdmine', 'qdtime', 'qdhistory', 'qd_mcounts', 'qdbest'];
let account_ = null;
let profile_ = null;
let signedIn = false;
let signupMode = false;
let showAuthPass = false;
const safe = (s) => String(s ?? '').replace(/[<>&"']/g, '');
const studentId = (p) => (p && p.student_no ? 'ZB-' + p.student_no : '');
const isAdmin = () => Boolean(profile_ && profile_.role === 'admin');
let syncTimer = null;

function sendEvent(type, qid, ok) {
  if (!sb) return;
  let device = localStorage.getItem('qd_device');
  if (!device) localStorage.setItem('qd_device', (device = crypto.randomUUID()));
  sb.from('events').insert({ device, type, qid: qid || null, ok: ok ?? null }).then(() => {});
}

async function cloudSave() {
  if (!account_) return;
  const data = {};
  SYNC_KEYS.forEach((k) => {
    const v = localStorage.getItem(k);
    if (v !== null) data[k] = v;
  });
  const updated = new Date().toISOString();
  const { error } = await sb.from('user_progress').upsert({ user_id: account_.id, data, updated });
  if (!error) localStorage.setItem('qd_synced', Date.parse(updated));
}
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(cloudSave, 3000);
}
function clearLocal() {
  [...SYNC_KEYS, 'qd_synced', 'qd_owner'].forEach((k) => localStorage.removeItem(k));
}

function passScore(pw) {
  let s = 0;
  if (pw.length >= 6) s += 30;
  if (pw.length >= 8) s += 20;
  if (/[A-Zأ-ي]/.test(pw)) s += 20;
  if (/[0-9٠-٩]/.test(pw)) s += 15;
  if (/[^A-Za-z0-9\u0600-\u06FF]/.test(pw)) s += 15;
  return Math.min(100, s);
}

function updatePassMeter(pw) {
  const bar = document.getElementById('auth-meter-bar');
  const txt = document.getElementById('auth-meter-txt');
  if (!bar || !txt) return;
  const sc = passScore(pw);
  bar.style.width = sc + '%';
  txt.textContent = 'قوة كلمة المرور: ' + (sc >= 75 ? 'قوية' : sc >= 45 ? 'متوسطة' : 'ضعيفة');
}

function authPage() {
  return `<form class="box narrow auth-card" onsubmit="event.preventDefault();authSubmit()">
    <div class="auth-tabs" role="tablist">
      <button type="button" class="${!signupMode ? 'on' : ''}" onclick="signupMode=false;route()">تسجيل الدخول</button>
      <button type="button" class="${signupMode ? 'on' : ''}" onclick="signupMode=true;route()">إنشاء حساب جديد</button>
    </div>
    ${signupMode ? `<div class="auth-field"><label for="a-name">الاسم</label><input id="a-name" placeholder="مثال: أحمد محمد" autocomplete="name" required></div>` : ''}
    <div class="auth-field">
      <label for="a-email">البريد الإلكتروني</label>
      <input id="a-email" type="email" dir="ltr" placeholder="student@example.com" autocomplete="email" required>
    </div>
    <div class="auth-field">
      <label for="a-pass">كلمة السر</label>
      <div class="auth-pass">
        <input id="a-pass" type="${showAuthPass ? 'text' : 'password'}" dir="ltr" placeholder="٦ أحرف على الأقل" autocomplete="${signupMode ? 'new-password' : 'current-password'}" minlength="6" required ${signupMode ? 'oninput="updatePassMeter(this.value)"' : ''}>
        <button type="button" onclick="showAuthPass=!showAuthPass;route()">${showAuthPass ? 'إخفاء' : 'إظهار'}</button>
      </div>
      ${signupMode ? `<div class="auth-meter"><i id="auth-meter-bar"></i></div><small id="auth-meter-txt">قوة كلمة المرور: ضعيفة</small>` : ''}
    </div>
    <button class="main" type="submit">${signupMode ? 'إنشاء الحساب' : 'دخول'}</button>
  </form>`;
}

function guard() {
  if (!signedIn && location.hash === '#app') location.hash = 'login';
  if (signedIn && location.hash === '#login') location.hash = 'app';
}

async function cloudInit() {
  if (!sb) return;
  PAGES.login = authPage;
  const { data } = await sb.auth.getSession();
  account_ = data.session ? data.session.user : null;
  signedIn = Boolean(account_);
  addEventListener('hashchange', guard);
  guard();
  if (!signedIn && location.hash === '#login') route();
  if (account_) {
    const p = await sb.from('profiles').select('*').eq('id', account_.id).maybeSingle();
    profile_ = p.data;
    if (profile_) {
      user = { name: safe(profile_.name) || 'طالب', email: safe(profile_.email) };
      put('qduser', user);
    }
  }
  if (account_) {
    const owner = localStorage.getItem('qd_owner');
    if (owner && owner !== account_.id) clearLocal(); // تقدم طالب آخر على نفس الجهاز
    const res = await sb.from('user_progress').select('data,updated').maybeSingle();
    if (res.error) return (account_ = null); // لا نرفع فوق تقدم لم نستطع قراءته
    localStorage.setItem('qd_owner', account_.id);
    const row = res.data;
    if (row && Date.parse(row.updated) > Number(localStorage.getItem('qd_synced') || 0)) {
      SYNC_KEYS.forEach((k) => {
        if (typeof row.data[k] === 'string') localStorage.setItem(k, row.data[k].replace(/[<>]/g, ''));
        else localStorage.removeItem(k);
      });
      localStorage.setItem('qd_synced', Date.parse(row.updated));
      return location.reload();
    }
    if (!row) await cloudSave();
  }
  // أسئلة قاعدة البيانات: المدفوعة لا تصل إلا للمشترك (RLS)
  const { data: qs } = await sb.from('questions').select('*').limit(1000);
  (qs || []).forEach((r) => {
    const id = 'p' + r.id;
    if (!BASE_QUESTIONS.some((x) => x.id === id)) {
      BASE_QUESTIONS.push({ id, skill: r.skill, q: r.q, opts: r.opts, ans: r.ans, exp: r.exp, diff: r.diff, diagram: null });
    }
  });
  // تحديث الواجهة إذا لم يكن المستخدم في منتصف جلسة سؤال
  if (typeof list !== 'undefined' && !list.length) {
    if (typeof inside !== 'undefined' && inside) open_(tab);
    else if (typeof route === 'function') route();
  }
}

async function authSubmit() {
  const val = (id) => (document.getElementById(id) || {}).value || '';
  const email = val('a-email').trim();
  const password = val('a-pass');
  const name = safe(val('a-name').trim());
  if (signupMode && !name) return toast('اكتب اسمك.');
  if (!email || password.length < 6) return toast('اكتب الإيميل وكلمة سر من ٦ أحرف على الأقل.');
  const { data, error } = signupMode
    ? await sb.auth.signUp({ email, password, options: { data: { name } } })
    : await sb.auth.signInWithPassword({ email, password });
  if (error) return toast(signupMode ? 'تعذر إنشاء الحساب. ربما الإيميل مسجل.' : 'الإيميل أو كلمة السر غير صحيحة.');
  if (!data.session) return toast('أكّد بريدك ثم سجّل الدخول.');
  location.hash = 'app';
  location.reload();
}

async function signOut() {
  await cloudSave();
  await sb.auth.signOut();
  clearLocal();
  localStorage.removeItem('qduser');
  location.hash = 'login';
  location.reload();
}

function syncHtml() {
  if (!sb || !account_) return '';
  const paid = profile_ && profile_.paid_until >= new Date().toISOString().slice(0, 10);
  const adminBtn = isAdmin()
    ? `<button class="main" onclick="location.href='admin.html'">دخول لوحة الإدارة</button>`
    : '';
  return `<div class="box">
    <div class="row">
      <h3>حسابي</h3>
      ${isAdmin() ? '<span class="badge easy">أدمن</span>' : ''}
    </div>
    <p>الاسم: <b>${safe(profile_?.name) || '—'}</b></p>
    <p>رقم الطالب: <b dir="ltr" style="user-select:all">${studentId(profile_) || '—'}</b></p>
    <p>البريد: <span dir="ltr">${safe(account_.email)}</span></p>
    <p>الاشتراك: ${paid ? 'مفعّل حتى ' + safe(profile_.paid_until) : 'مجاني'}</p>
    <div class="row">
      ${adminBtn}
      <button onclick="signOut()">تسجيل الخروج</button>
    </div>
  </div>`;
}

addEventListener('load', cloudInit);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cloudSave();
});
sendEvent('open');
