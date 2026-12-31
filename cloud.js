// الحسابات ومزامنة التقدم والإحصاءات
const SYNC_KEYS = ['qd2', 'qdrev', 'qdlog', 'qdflag', 'qdexam', 'qdmine', 'qdtime', 'qdhistory', 'qd_mcounts', 'qdbest'];
let account_ = null;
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

async function cloudInit() {
  if (!sb) return;
  const { data } = await sb.auth.getSession();
  account_ = data.session ? data.session.user : null;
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

async function authSubmit(isNew) {
  const email = document.getElementById('a-email').value.trim();
  const password = document.getElementById('a-pass').value;
  const { data, error } = isNew ? await sb.auth.signUp({ email, password }) : await sb.auth.signInWithPassword({ email, password });
  if (error) return toast(isNew ? 'تعذر إنشاء الحساب. كلمة السر ٦ أحرف على الأقل.' : 'الإيميل أو كلمة السر غير صحيحة.');
  if (!data.session) return toast('افتح رسالة التأكيد في بريدك ثم سجّل الدخول.');
  location.reload();
}
async function signOut() {
  await cloudSave();
  await sb.auth.signOut();
  clearLocal();
  location.reload();
}
function syncHtml() {
  if (!sb) return '';
  if (account_) return `<div class="box"><h3>حسابك</h3><p dir="ltr">${account_.email.replace(/[<>&]/g, '')}</p><button onclick="signOut()">تسجيل الخروج</button></div>`;
  return `<div class="box"><h3>حسابك</h3>
    <input id="a-email" type="email" dir="ltr" placeholder="الإيميل">
    <input id="a-pass" type="password" dir="ltr" placeholder="كلمة السر">
    <button class="main" onclick="authSubmit(false)">دخول</button> <button onclick="authSubmit(true)">حساب جديد</button></div>`;
}

addEventListener('load', cloudInit);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cloudSave();
});
sendEvent('open');
