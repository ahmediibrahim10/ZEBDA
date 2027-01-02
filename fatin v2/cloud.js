// الحسابات ومزامنة التقدم والإحصاءات
const SYNC_KEYS = ['qd2', 'qdrev', 'qdlog', 'qdflag', 'qdexam', 'qdmine', 'qdtime', 'qdhistory', 'qd_mcounts', 'qdbest', 'qd_snapshots'];
let account_ = null;
let profile_ = null;
let signedIn = false;
let signupMode = false;
let showAuthPass = false;
const safe = (s) => String(s ?? '').replace(/[<>&"']/g, '');
const studentId = (p) => (p && p.student_no ? 'ZB-' + p.student_no : '');
const isAdmin = () => Boolean(profile_ && profile_.role === 'admin');
let syncTimer = null;
let syncReady = false; // لا نرفع التقدم قبل قراءة نسخة السحابة

// الدخول باسم مستخدم: Supabase يحتاج صيغة إيميل، فنكوّن عنوانًا داخليًا لا يظهر للمستخدم
const LOGIN_DOMAIN = '@user.zubda.invalid';
// الحسابات القديمة تكتب إيميلها كما هو في خانة اسم المستخدم
const toLoginEmail = (u) => (u.includes('@') ? u : u + LOGIN_DOMAIN);
const toUsername = (e) => String(e || '').replace(LOGIN_DOMAIN, '');

function sendEvent(type, qid, ok) {
  if (!sb) return;
  let device = localStorage.getItem('qd_device');
  if (!device) localStorage.setItem('qd_device', (device = crypto.randomUUID()));
  sb.from('events').insert({ device, type, qid: qid || null, ok: ok ?? null }).then(() => {});
  if (type === 'answer' && account_) {
    sb.rpc('record_solve', { p_ok: Boolean(ok) }).then(({ data }) => {
      if (data && data.ok && profile_) {
        profile_.streak_days = data.streak_days;
        profile_.today_correct = data.today_correct;
        profile_.week_correct = data.week_correct;
      }
    });
  }
}

async function cloudSave() {
  if (!account_ || !syncReady) return false;
  const data = {};
  SYNC_KEYS.forEach((k) => {
    const v = localStorage.getItem(k);
    if (v !== null) data[k] = v;
  });
  const updated = new Date().toISOString();
  const { error } = await sb.from('user_progress').upsert({ user_id: account_.id, data, updated });
  if (!error) localStorage.setItem('qd_synced', Date.parse(updated));
  return !error;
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

// تبديل التبويب بدون مسح ما كتبه المستخدم
function setAuthMode(mode) {
  const ids = ['a-name', 'a-user', 'a-pass'];
  const values = ids.map((id) => document.getElementById(id)?.value);
  signupMode = mode;
  route();
  ids.forEach((id, i) => {
    const el = document.getElementById(id);
    if (el && values[i]) el.value = values[i];
  });
  updatePassMeter(document.getElementById('a-pass')?.value || '');
}

function toggleAuthPass(btn) {
  showAuthPass = !showAuthPass;
  document.getElementById('a-pass').type = showAuthPass ? 'text' : 'password';
  btn.textContent = showAuthPass ? 'إخفاء' : 'إظهار';
}

function authPage() {
  return `<form class="box narrow auth-card" onsubmit="event.preventDefault();authSubmit()">
    <div class="auth-tabs" role="tablist">
      <button type="button" class="${!signupMode ? 'on' : ''}" onclick="setAuthMode(false)">تسجيل الدخول</button>
      <button type="button" class="${signupMode ? 'on' : ''}" onclick="setAuthMode(true)">إنشاء حساب جديد</button>
    </div>
    ${signupMode ? `<div class="auth-field"><label for="a-name">الاسم</label><input id="a-name" placeholder="مثال: أحمد محمد" autocomplete="name" required></div>` : ''}
    <div class="auth-field">
      <label for="a-user">البريد الإلكتروني</label>
      <input id="a-user" type="${signupMode ? 'email' : 'text'}" dir="ltr" placeholder="student@example.com" autocomplete="username" autocapitalize="none" spellcheck="false" required>
    </div>
    <div class="auth-field">
      <label for="a-pass">كلمة السر</label>
      <div class="auth-pass">
        <input id="a-pass" type="${showAuthPass ? 'text' : 'password'}" dir="ltr" placeholder="٦ أحرف على الأقل" autocomplete="${signupMode ? 'new-password' : 'current-password'}" minlength="6" required ${signupMode ? 'oninput="updatePassMeter(this.value)"' : ''}>
        <button type="button" onclick="toggleAuthPass(this)">${showAuthPass ? 'إخفاء' : 'إظهار'}</button>
      </div>
      ${signupMode ? `<div class="auth-meter"><i id="auth-meter-bar"></i></div><small id="auth-meter-txt">قوة كلمة المرور: ضعيفة</small>` : ''}
    </div>
    <button class="main" type="submit">${signupMode ? 'إنشاء الحساب' : 'دخول'}</button>
    ${signupMode ? '' : '<button type="button" onclick="forgotPass()">نسيت كلمة السر؟</button>'}
  </form>`;
}

async function forgotPass() {
  const email = (document.getElementById('a-user').value || '').trim().toLowerCase();
  if (!sb) return toast('الاتصال بخدمة الحسابات غير متاح حاليًا.');
  if (!email.includes('@')) return toast('اكتب بريدك الإلكتروني أول.');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
  toast(error ? 'تعذر إرسال الرابط، حاول بعد شوي.' : 'إذا كان البريد مسجلًا بيوصلك رابط تغيير كلمة السر.');
}

const resetPage = () => `<div class="box narrow">
  <h3>كلمة سر جديدة</h3>
  <input id="new-pass" type="password" dir="ltr" autocomplete="new-password" placeholder="٦ أحرف على الأقل">
  <button class="main" onclick="saveNewPass()">حفظ</button>
</div>`;

async function saveNewPass() {
  const password = document.getElementById('new-pass').value;
  if (password.length < 6) return toast('كلمة السر ٦ أحرف على الأقل.');
  const { error } = await sb.auth.updateUser({ password });
  if (error) return toast('تعذر تغيير كلمة السر. اطلب رابطًا جديدًا.');
  location.hash = 'app';
  location.reload();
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
  if (IS_RECOVERY && account_) {
    PAGES.reset = resetPage;
    location.hash = 'reset';
    return;
  }
  addEventListener('hashchange', guard);
  guard();
  if (!signedIn && location.hash === '#login') route();
  if (account_) {
    // التحقق من السيرفر أن الحساب ما زال موجودًا ولم يُحذف
    const { data: uCheck, error: uErr } = await sb.auth.getUser();
    // انقطاع الإنترنت أو عطل مؤقت لا يعني حذف الحساب، فلا نمسح التقدم
    const gone = uErr ? [401, 403, 404].includes(uErr.status) : !uCheck?.user;
    if (uErr && !gone) return;
    if (gone) {
      await sb.auth.signOut();
      clearLocal();
      localStorage.removeItem('qduser');
      account_ = null;
      signedIn = false;
      location.hash = 'login';
      return location.reload();
    }
    const p = await sb.from('profiles').select('*').eq('id', account_.id).maybeSingle();
    // غياب صف profiles لا يعني أن الحساب محذوف (getUser تحقق من ذلك أعلاه)
    if (!p.error && !p.data) console.warn('No profile row for user', account_.id);
    profile_ = p.data;
    if (profile_) {
      user = {
        name: safe(profile_.name) || 'طالب',
        email: safe(toUsername(profile_.email)),
        avatar: safe(profile_.avatar) || 'av1',
        bio: safe(profile_.bio) || ''
      };
      put('qduser', user);
    }
  }
  if (account_) {
    const owner = localStorage.getItem('qd_owner');
    if (owner && owner !== account_.id) clearLocal(); // تقدم طالب آخر على نفس الجهاز
    // لازم نحدد صاحب الصف: الأدمن يقرأ تقدم كل الطلاب
    const res = await sb.from('user_progress').select('data,updated').eq('user_id', account_.id).maybeSingle();
    if (res.error) {
      // تبقى مسجلًا، ونوقف المزامنة فقط حتى لا نرفع فوق تقدم لم نقرأه
      console.error('Progress load failed:', res.error);
    } else {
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
      syncReady = true;
      if (!row) await cloudSave();
    }
  }
  // أسئلة قاعدة البيانات: المدفوعة لا تصل إلا للمشترك (RLS)
  const { data: qs } = await sb.from('questions').select('*').limit(1000);
  (qs || []).forEach((r) => {
    const id = 'p' + r.id;
    if (!BASE_QUESTIONS.some((x) => x.id === id)) {
      BASE_QUESTIONS.push({ id, skill: r.skill, q: r.q, opts: r.opts, ans: r.ans, exp: r.exp, diff: r.diff, diagram: r.svg ? { type: 'svg', svg: cleanSvg(r.svg) } : null });
    }
  });
  assignGroups();
  // تحديث الواجهة إذا لم يكن المستخدم في منتصف جلسة سؤال
  if (typeof list !== 'undefined' && !list.length) {
    if (typeof inside !== 'undefined' && inside) open_(tab);
    else if (typeof route === 'function') route();
  }
  if (account_) {
    sb.rpc('pop_my_nudges').then(({ data: nudges }) => {
      if (Array.isArray(nudges) && nudges.length) {
        const first = nudges[0];
        toast(`تشجيع من ${safe(first.from_name)} في جروب «${safe(first.group_name)}»: يلا نكمل مذاكرة!`);
      }
    });
  }
}

async function authSubmit() {
  const val = (id) => (document.getElementById(id) || {}).value || '';
  const username = val('a-user').trim().toLowerCase();
  const email = toLoginEmail(username);
  const password = val('a-pass');
  const name = safe(val('a-name').trim());
  const submit = document.querySelector('.auth-card button[type="submit"]');
  const originalLabel = submit ? submit.textContent : '';

  if (!sb) return toast('الاتصال بخدمة الحسابات غير متاح حاليًا. حدّث الصفحة وحاول مرة أخرى.');
  if (signupMode && !name) return toast('اكتب اسمك.');
  if (signupMode && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) return toast('اكتب بريدًا إلكترونيًا صحيحًا.');
  if (!username || password.length < 6) return toast('اكتب البريد الإلكتروني وكلمة سر من ٦ أحرف على الأقل.');
  if (submit) {
    submit.disabled = true;
    submit.textContent = signupMode ? 'جارٍ إنشاء الحساب...' : 'جارٍ تسجيل الدخول...';
  }

  try {
    const { data, error } = signupMode
      ? await sb.auth.signUp({ email, password, options: { data: { name } } })
      : await sb.auth.signInWithPassword({ email, password });

    if (error) {
      console.error(signupMode ? 'Supabase signup error:' : 'Supabase signin error:', error);
      const raw = String(error.message || '');
      const code = String(error.code || '');
      let message;
      if (/database error/i.test(raw)) {
        message = 'تعذر حفظ بيانات الحساب في قاعدة البيانات. تواصل مع الإدارة.';
      } else if (/invalid login credentials/i.test(raw)) {
        message = 'البريد أو كلمة السر غير صحيحة.';
      } else if (/already registered|already exists|user.*exists/i.test(raw) || /user_already_exists|email_exists|identity_already_exists/i.test(code)) {
        message = 'هذا البريد مسجّل من قبل. جرّب تسجيل الدخول.';
      } else if (/weak password|password.*(short|characters|length)/i.test(raw) || /weak_password/i.test(code)) {
        message = 'كلمة السر ضعيفة. استخدم كلمة سر أطول من ٦ أحرف.';
      } else if (/signup.*disabled|signups.*disabled/i.test(raw) || /signup_disabled/i.test(code)) {
        message = 'إنشاء الحسابات متوقف حاليًا من إعدادات الخدمة.';
      } else if (/rate limit|too many requests/i.test(raw) || /over_email_send_rate_limit|over_request_rate_limit/i.test(code)) {
        message = 'محاولات كثيرة في وقت قصير. انتظر شوي وجرّب مرة ثانية.';
      } else if (/invalid email/i.test(raw)) {
        message = 'صيغة البريد الإلكتروني غير صحيحة.';
      } else {
        message = 'تعذر ' + (signupMode ? 'إنشاء الحساب' : 'تسجيل الدخول') + ': ' + (raw || 'خطأ غير معروف');
      }
      return toast(message);
    }

    if (!data.session) {
      console.error('No session returned. Check that "Confirm email" is disabled in Supabase.');
      return toast('تعذر فتح الحساب تلقائيًا. جرّب تسجيل الدخول، وإن استمرت المشكلة تواصل مع الإدارة.');
    }
    signedIn = true; // حتى لا يعيدنا guard إلى صفحة الدخول قبل إعادة التحميل
    location.hash = 'app';
    location.reload();
  } catch (e) {
    console.error('Authentication request failed:', e);
    toast('تعذر الاتصال بخدمة الحسابات: ' + (e?.message || 'تحقق من الإنترنت وحاول مرة أخرى.'));
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = originalLabel;
    }
  }
}

async function signOut() {
  const saved = await cloudSave().catch(() => false);
  if (!saved && !confirm('تعذر حفظ تقدمك في السحابة، وتسجيل الخروج سيمسحه من هذا الجهاز. هل تريد المتابعة؟')) return;
  const { error } = await sb.auth.signOut({ scope: 'local' });
  if (error) return toast('تعذر تسجيل الخروج. تحقق من الإنترنت وحاول مرة أخرى.');
  // حتى لا يعيدنا guard إلى التطبيق قبل إعادة التحميل
  account_ = null;
  signedIn = false;
  syncReady = false;
  clearLocal();
  localStorage.removeItem('qduser');
  location.hash = 'login';
  location.reload();
}

async function updateMyProfile(name, avatar, bio) {
  const cleanName = safe(String(name || '').trim()).slice(0, 40);
  const cleanBio = safe(String(bio || '').trim()).slice(0, 100);
  const cleanAv = /^av[1-8]$/.test(avatar) ? avatar : 'av1';
  if (cleanName.length < 2) throw new Error('اكتب اسمًا لا يقل عن حرفين.');

  if (sb && account_) {
    const { data, error } = await sb.rpc('update_my_profile', {
      p_name: cleanName,
      p_avatar: cleanAv,
      p_bio: cleanBio
    });
    if (error) throw error;
    if (profile_) {
      profile_.name = data.name;
      profile_.avatar = data.avatar;
      profile_.bio = data.bio;
    }
  }
  user = {
    name: cleanName,
    email: (user && user.email) || (account_ && toUsername(account_.email)) || '',
    avatar: cleanAv,
    bio: cleanBio
  };
  put('qduser', user);
}

function syncHtml() {
  if (!sb || !account_) return '';
  const paid = profile_ && profile_.paid_until >= new Date().toLocaleDateString('en-CA');
  const adminBtn = isAdmin()
    ? `<button class="main" onclick="location.href='admin.html'">دخول لوحة الإدارة</button>`
    : '';
  const av = typeof avatarSvg === 'function' ? avatarSvg(profile_?.avatar || 'av1', 52) : '';
  return `<div class="box">
    <div class="row">
      <div class="row">
        ${av}
        <div>
          <h3 style="margin:0">${safe(profile_?.name) || '—'}</h3>
          <small dir="ltr" style="user-select:all">${studentId(profile_) || '—'} · ${safe(toUsername(account_.email))}</small>
        </div>
      </div>
      ${isAdmin() ? '<span class="badge easy">أدمن</span>' : ''}
    </div>
    ${profile_?.bio ? `<p style="margin:8px 0 4px;color:var(--mute)">${safe(profile_.bio)}</p>` : ''}
    <p style="margin:8px 0">الاشتراك: ${paid ? 'مفعّل حتى ' + safe(profile_.paid_until) : 'مجاني'}</p>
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

// === الليدر بورد والجروبات أونلاين (YPT) ===
let activeGroupChan = null;
let activePresenceMap = {};
let groupSyncCb = null; // يتحدث مع كل فتح للجروب حتى لا تُعرض بيانات قديمة
let currentActivity = 'متصل';
let activitySince = Date.now();

function setLiveActivity(label) {
  currentActivity = label || 'متصل';
  activitySince = Date.now();
  if (activeGroupChan && account_) {
    activeGroupChan.track({
      user_id: account_.id,
      name: (profile_ && profile_.name) || 'طالب',
      student_no: (profile_ && profile_.student_no) || '',
      activity: currentActivity,
      since: activitySince
    }).catch(() => {});
  }
}

function leaveGroupPresence() {
  if (activeGroupChan && sb) {
    sb.removeChannel(activeGroupChan);
    activeGroupChan = null;
    activePresenceMap = {};
  }
}

function joinGroupPresence(groupId, onSync) {
  if (!sb || !account_) return;
  groupSyncCb = onSync;
  if (activeGroupChan && activeGroupChan.topic === 'realtime:group:' + groupId) {
    setLiveActivity(currentActivity);
    return;
  }
  leaveGroupPresence();
  activeGroupChan = sb.channel('group:' + groupId, {
    config: { presence: { key: account_.id } }
  });
  activeGroupChan.on('presence', { event: 'sync' }, () => {
    const state = activeGroupChan.presenceState();
    const map = {};
    Object.keys(state).forEach((k) => {
      const arr = state[k] || [];
      if (arr.length) map[k] = arr[arr.length - 1];
    });
    activePresenceMap = map;
    if (groupSyncCb) groupSyncCb(map);
  });
  activeGroupChan.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      await activeGroupChan.track({
        user_id: account_.id,
        name: (profile_ && profile_.name) || 'طالب',
        student_no: (profile_ && profile_.student_no) || '',
        activity: currentActivity,
        since: activitySince
      });
    }
  });
}

async function fetchLeaderboard(mode) {
  if (!sb || !account_) return null;
  const { data, error } = await sb.rpc('get_leaderboard', { p_mode: mode || 'today' });
  if (error) throw error;
  return data;
}

async function fetchMyGroups() {
  if (!sb || !account_) return [];
  const { data, error } = await sb.from('study_groups').select('id,name,description,invite_code,daily_goal,created_at').order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

async function createGroup(name, desc, goal) {
  const { data, error } = await sb.rpc('create_study_group', { p_name: name, p_desc: desc, p_goal: goal });
  if (error) throw error;
  return data;
}

async function joinGroupByCode(code) {
  const { data, error } = await sb.rpc('join_study_group', { p_code: code });
  if (error) throw error;
  return data;
}

async function leaveGroup(groupId) {
  const { error } = await sb.rpc('leave_study_group', { p_group_id: groupId });
  if (error) throw error;
}

async function fetchGroupDetails(groupId) {
  const { data, error } = await sb.rpc('get_group_details', { p_group_id: groupId });
  if (error) throw error;
  return data;
}

async function sendNudge(groupId, toUserId) {
  const { error } = await sb.rpc('send_nudge', { p_group_id: groupId, p_to_user: toUserId });
  if (error) throw error;
}
