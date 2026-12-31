// الحسابات ومزامنة التقدم والإحصاءات
const SYNC_KEYS = ['qd2', 'qdrev', 'qdlog', 'qdflag', 'qdexam', 'qdmine', 'qdtime', 'qdhistory', 'qd_mcounts', 'qdbest'];
let account_ = null;
let profile_ = null;
let signedIn = false;
let signupMode = false;
const safe = (s) => String(s ?? '').replace(/[<>&"']/g, '');
const studentId = (p) => (p && p.student_no ? 'ZB-' + p.student_no : '');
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

function authPage() {
  return `<div class="box narrow"><h3>${signupMode ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}</h3>
    ${signupMode ? '<input id="a-name" placeholder="الاسم" autocomplete="name">' : ''}
    <input id="a-email" type="email" dir="ltr" placeholder="البريد الإلكتروني" autocomplete="email">
    <input id="a-pass" type="password" dir="ltr" placeholder="كلمة السر (٦ أحرف على الأقل)">
    <label><input type="checkbox" onchange="document.getElementById('a-pass').type = this.checked ? 'text' : 'password'"> إظهار كلمة السر</label>
    <button class="main" onclick="authSubmit()">${signupMode ? 'إنشاء الحساب' : 'دخول'}</button>
    <button onclick="signupMode = !signupMode; route()">${signupMode ? 'عندي حساب' : 'حساب جديد'}</button></div>`;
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
  (qs || []).forEach((r) =>
    BASE_QUESTIONS.push({ id: 'p' + r.id, skill: r.skill, q: r.q, opts: r.opts, ans: r.ans, exp: r.exp, diff: r.diff, diagram: null })
  );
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
  return `<div class="box"><h3>حسابي</h3>
    <p>الاسم: <b>${safe(profile_?.name) || '—'}</b></p>
    <p>رقم الطالب: <b dir="ltr" style="user-select:all">${studentId(profile_) || '—'}</b></p>
    <p>البريد: <span dir="ltr">${safe(account_.email)}</span></p>
    <p>الاشتراك: ${paid ? 'مفعّل حتى ' + safe(profile_.paid_until) : 'مجاني'}</p>
    <button onclick="signOut()">تسجيل الخروج</button></div>`;
}

addEventListener('load', cloudInit);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cloudSave();
});
sendEvent('open');
