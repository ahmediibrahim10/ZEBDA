const loginName = (e) => String(e || '').replace('@user.zubda.invalid', '');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const say = (t) => ($('msg').textContent = t);
const ar = (n) => Number(n).toLocaleString('ar-EG', { useGrouping: false });
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let myUserId = null;
let activeTab = 'students';
let studentFilter = 'all';
let studentSearch = '';
let studentSort = 'new';
let qSearch = '';

// مزامنة المظهر مع إعدادات التطبيق
function applyAdminTheme() {
  const t = localStorage.getItem('qdtheme');
  const root = document.documentElement;
  if (t === 'dark' || t === 'light') root.setAttribute('data-theme', t);
  else root.removeAttribute('data-theme');
  const btn = $('theme-btn');
  if (btn) {
    const isDark = t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    btn.textContent = isDark ? 'الوضع الفاتح' : 'الوضع الداكن';
  }
}
function toggleAdminTheme() {
  const t = localStorage.getItem('qdtheme');
  const isDark = t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  localStorage.setItem('qdtheme', isDark ? 'light' : 'dark');
  applyAdminTheme();
}
applyAdminTheme();

function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

const table = (head, rows) =>
  `<div class="admin-table-wrap"><table class="admin-table"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;

function openTab(name) {
  activeTab = name;
  ['students', 'questions', 'stats'].forEach((t) => {
    const b = $('tab-' + t);
    if (b) b.classList.toggle('on', t === name);
  });
  if (name === 'students') students();
  else if (name === 'questions') questions();
  else stats();
}

async function start() {
  if (!sb) return say('إعدادات config.js غير مكتملة.');
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    say('يجب تسجيل الدخول أولًا بحساب الأدمن.');
    $('view').innerHTML = `<div class="box narrow"><h3>غير مسجل</h3><p>سجّل الدخول من التطبيق بحساب الإدارة ثم عد إلى هذه الصفحة.</p><a class="btn main" href="index.html#login">تسجيل الدخول</a></div>`;
    return;
  }
  myUserId = data.session.user.id;
  const me = await sb.from('profiles').select('role,name,email').eq('id', myUserId).single();
  if (me.data?.role !== 'admin') {
    say('هذا الحساب لا يملك صلاحية الإدارة.');
    $('view').innerHTML = `<div class="box narrow"><h3>وصول مرفوض</h3><p>هذه اللوحة مخصصة لحسابات الإدارة فقط.</p><a class="btn main" href="index.html#app">العودة للتطبيق</a></div>`;
    return;
  }
  say(`مرحبًا ${me.data.name || loginName(me.data.email)} · صلاحية الإدارة مفعّلة`);
  $('nav').hidden = false;
  openTab('students');
}

async function students() {
  let req = sb.from('profiles').select('*', { count: 'exact' }).order('student_no', { ascending: false }).limit(200);
  const q = studentSearch.trim();
  const no = q.match(/^(?:zb-?)?(\d+)$/i);
  if (no) req = req.eq('student_no', no[1]);
  else if (q) {
    const term = q.replace(/[,()"\\%]/g, '');
    req = req.or(`name.ilike.%${term}%,email.ilike.%${term}%`);
  }

  const [{ data, count, error }, qStats] = await Promise.all([
    req,
    sb.from('questions').select('id,premium')
  ]);
  if (error) return toast(error.message);

  const allRows = data || [];
  const today = todayStr();
  const activeSubs = allRows.filter((u) => u.paid_until && u.paid_until >= today).length;
  const adminCount = allRows.filter((u) => u.role === 'admin').length;
  const cloudQs = qStats.data || [];
  const paidQs = cloudQs.filter((x) => x.premium).length;

  const filtered = allRows.filter((u) => {
    const isPaid = u.paid_until && u.paid_until >= today;
    if (studentFilter === 'paid') return isPaid;
    if (studentFilter === 'free') return !isPaid && u.role !== 'admin';
    if (studentFilter === 'admin') return u.role === 'admin';
    return true;
  });

  const prog = filtered.length
    ? await sb.from('user_progress').select('user_id,data,updated').in('user_id', filtered.map((u) => u.id))
    : { data: [] };
  const by = Object.fromEntries((prog.data || []).map((p) => [p.user_id, p]));

  const solved = (id) => {
    try {
      const raw = by[id]?.data?.qd2;
      return Object.values((typeof raw === 'string' ? JSON.parse(raw) : raw) || {});
    } catch (e) {
      return [];
    }
  };
  const accuracy = (id) => {
    const v = solved(id);
    return v.length ? v.filter((x) => x === 1).length / v.length : -1;
  };
  const sorters = {
    new: (a, b) => (b.student_no || 0) - (a.student_no || 0),
    name: (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'),
    solved: (a, b) => solved(b.id).length - solved(a.id).length,
    accuracy: (a, b) => accuracy(b.id) - accuracy(a.id),
    active: (a, b) => String(by[b.id]?.updated || '').localeCompare(String(by[a.id]?.updated || '')),
    expiry: (a, b) => String(a.paid_until || '9999').localeCompare(String(b.paid_until || '9999'))
  };
  filtered.sort(sorters[studentSort]);

  const info = (id) => {
    const row = by[id];
    let v = [];
    try {
      const raw = row?.data?.qd2;
      const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
      v = Object.values(parsed || {});
    } catch (e) {}
    const ok = v.filter((x) => x === 1).length;
    return [ar(v.length), v.length ? ar(Math.round((100 * ok) / v.length)) + '٪' : '—', row?.updated ? String(row.updated).slice(0, 10) : '—'];
  };

  const statusBadge = (u) => {
    if (u.role === 'admin') return '<span class="badge easy">أدمن</span>';
    if (u.paid_until && u.paid_until >= today) return `<span class="badge easy">نشط حتى ${esc(u.paid_until)}</span>`;
    if (u.paid_until) return `<span class="badge hard">منتهي (${esc(u.paid_until)})</span>`;
    return '<span class="badge">مجاني</span>';
  };

  $('view').innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><b>${ar(count || allRows.length)}</b><small>إجمالي الحسابات</small></div>
      <div class="stat-card"><b>${ar(activeSubs)}</b><small>مشترك نشط</small></div>
      <div class="stat-card"><b>${ar(adminCount)}</b><small>حسابات الإدارة</small></div>
      <div class="stat-card"><b>${ar(cloudQs.length)}</b><small>أسئلة السحابة (${ar(paidQs)} مدفوع)</small></div>
    </div>

    <div class="box">
      <div class="row" style="margin-bottom:10px">
        <input id="s-search" style="flex:1;min-width:220px" placeholder="بحث: ZB-1001 أو الاسم أو البريد" value="${esc(studentSearch)}" onchange="studentSearch=this.value;students()">
        <select style="width:auto" onchange="studentSort=this.value;students()">
          ${[
            ['new', 'الأحدث تسجيلًا'],
            ['name', 'الاسم'],
            ['solved', 'الأكثر حلًا'],
            ['accuracy', 'الأعلى دقة'],
            ['active', 'آخر نشاط'],
            ['expiry', 'أقرب انتهاء اشتراك']
          ]
            .map(([k, lbl]) => `<option value="${k}" ${studentSort === k ? 'selected' : ''}>${lbl}</option>`)
            .join('')}
        </select>
        <div class="filters">
          ${[
            ['all', 'الكل'],
            ['paid', 'مشترك نشط'],
            ['free', 'مجاني / منتهي'],
            ['admin', 'الأدمن']
          ]
            .map(([k, lbl]) => `<button class="chip ${studentFilter === k ? 'on' : ''}" onclick="studentFilter='${k}';students()">${lbl}</button>`)
            .join('')}
        </div>
      </div>
      ${
        filtered.length
          ? table(
              ['الرقم', 'الاسم والبريد', 'محلول', 'الدقة', 'آخر نشاط', 'الخطة', 'إدارة الاشتراك والصلاحية'],
              filtered.map((u) => [
                '<b dir="ltr">ZB-' + (u.student_no || '—') + '</b>',
                `<b>${esc(u.name || '—')}</b><br><small dir="ltr">${esc(loginName(u.email))}</small>`,
                ...info(u.id),
                statusBadge(u) + (u.is_protected ? ' <span class="badge medium">محمي</span>' : ''),
                `<div class="admin-actions">
                  <button onclick="grant('${u.id}',7)">+٧ أيام</button>
                  <button class="main" onclick="grant('${u.id}',30)">+شهر</button>
                  <button onclick="grant('${u.id}',90)">+٣ أشهر</button>
                  <button onclick="grant('${u.id}',365)">+سنة</button>
                  <button onclick="grant('${u.id}',0)">إلغاء</button>
                  ${u.id !== myUserId && !u.is_protected ? `<button onclick="toggleRole('${u.id}','${u.role}')">${u.role === 'admin' ? 'تحويل لطالب' : 'ترقية لأدمن'}</button>` : ''}
                  ${u.id !== myUserId && !u.is_protected ? `<button style="border-color:var(--nol);color:var(--nol)" data-name="${esc(loginName(u.email))}" onclick="deleteAccount('${u.id}',this.dataset.name)">حذف الحساب</button>` : ''}
                </div>
                <div class="admin-actions" style="margin-top:6px">
                  <input type="date" id="exp-${u.id}" min="${today}" value="${esc(u.paid_until || today)}" style="width:auto;min-height:32px;padding:2px 6px;font-size:12px">
                  <button onclick="setExactDate('${u.id}')">تحديد التاريخ</button>
                </div>`
              ])
            )
          : '<p style="margin:8px 0"><small>لا توجد نتائج مطابقة.</small></p>'
      }
    </div>`;
}

async function grant(id, days) {
  if (!confirm(days ? `تفعيل الاشتراك لمدة ${days} يومًا؟` : 'إلغاء الاشتراك لهذا الحساب؟')) return;
  let paid_until = null;
  if (days) {
    const { data } = await sb.from('profiles').select('paid_until').eq('id', id).single();
    const from = Math.max(Date.now(), data?.paid_until ? Date.parse(data.paid_until) : 0);
    paid_until = new Date(from + days * 864e5).toLocaleDateString('en-CA');
  }
  const { error } = await sb.from('profiles').update({ paid_until }).eq('id', id);
  toast(error ? error.message : days ? `تم التفعيل حتى ${paid_until}` : 'تم إلغاء الاشتراك.');
  students();
}

async function setExactDate(id) {
  const input = document.getElementById('exp-' + id);
  const paid_until = input ? input.value : '';
  if (!paid_until) return toast('اختر تاريخًا صحيحًا أولًا.');
  if (!confirm(`تحديد انتهاء الاشتراك بتاريخ ${paid_until}؟`)) return;
  const { error } = await sb.from('profiles').update({ paid_until }).eq('id', id);
  toast(error ? error.message : `تم تحديد الاشتراك حتى ${paid_until}`);
  students();
}

async function deleteAccount(id, email) {
  if (!confirm(`تحذير نهائي: سيتم حذف حساب (${email}) من تسجيل الدخول وقاعدة البيانات، مع جميع بياناته المرتبطة. لا يمكن التراجع. هل أنت متأكد؟`)) return;
  say(`جارٍ حذف الحساب (${email}) من نظام تسجيل الدخول وقاعدة البيانات...`);
  const { data, error } = await sb.rpc('delete_user_account', { target_id: id });
  if (error || data !== true) {
    console.error('delete_user_account error:', error || 'RPC did not confirm deletion');
    const msg = error && (error.code === '42883' || /function .*delete_user_account.*does not exist/i.test(error.message || ''))
      ? 'وظيفة الحذف غير مثبتة. شغّل ملف admin_delete_user.sql في Supabase SQL Editor ثم أعد المحاولة.'
      : 'لم يتم تأكيد حذف الحساب بالكامل: ' + (error?.message || 'الوظيفة لم تؤكد حذف مستخدم Auth. لم يتم عرض العملية كنجاح.');
    say(msg);
    toast(msg);
    return;
  }
  say(`تم حذف الحساب (${email}) بالكامل من تسجيل الدخول وقاعدة البيانات.`);
  toast('تم حذف الحساب نهائيًا.');
  await students();
}

async function toggleRole(id, currentRole) {
  const nextRole = currentRole === 'admin' ? 'student' : 'admin';
  if (!confirm(nextRole === 'admin' ? 'ترقية هذا الحساب لصلاحية الأدمن؟' : 'إزالة صلاحية الأدمن عن هذا الحساب؟')) return;
  const { error } = await sb.from('profiles').update({ role: nextRole }).eq('id', id);
  toast(error ? error.message : 'تم تحديث الصلاحية.');
  students();
}

async function questions() {
  const { data, error } = await sb.from('questions').select('*').order('id', { ascending: false }).limit(200);
  if (error) return toast(error.message);
  const all = data || [];
  const filtered = qSearch.trim() ? all.filter((q) => q.q.includes(qSearch.trim())) : all;

  $('view').innerHTML = `
    <div class="box">
      <h3>إضافة سريعة</h3>
      <p style="margin:8px 0"><small>اكتب كل سؤال وتحته ٤ اختيارات، وحط * قبل الصح، وسيب سطر فاضي بين الأسئلة. أو انسخ الصفوف من Excel بالترتيب: السؤال، أ، ب، ج، د، الإجابة، الشرح.</small></p>
      <div class="admin-form-grid">
        <label>المهارة
          <select id="quick-skill">${SKILLS.map((sk) => `<option value="${sk.id}">${sk.name}</option>`).join('')}</select>
        </label>
        <label>الصعوبة
          <select id="quick-diff"><option value="easy">سهل</option><option value="medium" selected>متوسط</option><option value="hard">صعب</option></select>
        </label>
        <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="quick-prem" checked style="width:auto;min-height:auto"> للمشتركين فقط</label>
      </div>
      <textarea id="quick" rows="10" style="margin-top:8px" placeholder="ما نصف ٢٠؟&#10;٥&#10;*١٠&#10;١٥&#10;٢٠&#10;الشرح: ٢٠ ÷ ٢ = ١٠"></textarea>
      <div class="row" style="margin-top:8px">
        <button onclick="previewQuick()">معاينة</button>
        <button class="main" onclick="publishQuick()">نشر الكل</button>
      </div>
      <div id="quick-preview"></div>
    </div>

    <div class="box">
      <h3>إضافة سؤال واحد</h3>
      <div class="admin-form-grid" style="margin-top:10px">
        <label>المهارة
          <select id="q-skill">${SKILLS.map((sk) => `<option value="${sk.id}">${sk.name}</option>`).join('')}</select>
        </label>
        <label>الصعوبة
          <select id="q-diff"><option value="easy">سهل</option><option value="medium" selected>متوسط</option><option value="hard">صعب</option></select>
        </label>
        <label>الإجابة الصحيحة
          <select id="q-ans"><option value="0">أ</option><option value="1">ب</option><option value="2">ج</option><option value="3">د</option></select>
        </label>
      </div>
      <label style="display:block;margin-top:8px">نص السؤال
        <textarea id="q-text" placeholder="اكتب نص السؤال هنا..."></textarea>
      </label>
      <div class="admin-form-grid" style="margin-top:8px">
        <input id="q-o0" placeholder="الاختيار أ">
        <input id="q-o1" placeholder="الاختيار ب">
        <input id="q-o2" placeholder="الاختيار ج">
        <input id="q-o3" placeholder="الاختيار د">
      </div>
      <label style="display:block;margin-top:8px">الشرح المختصر
        <input id="q-exp" placeholder="طريقة الحل باختصار">
      </label>
      <div class="row" style="margin-top:10px">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="q-prem" checked style="width:auto;min-height:auto"> للمشتركين فقط (مدفوع)
        </label>
        <button class="main" onclick="addSingleQuestion()">نشر السؤال في السحابة</button>
      </div>
    </div>

    <details class="box">
      <summary style="cursor:pointer;font-weight:700">استيراد جماعي (JSON)</summary>
      <p style="margin:8px 0"><small>الصق ناتج المساعد كما هو، ثم اضغط «معاينة» وبعدها «استيراد».</small></p>
      <textarea id="json" dir="ltr" placeholder='[[6, "ما نصف ٢٠؟", "٥|١٠|١٥|٢٠", 1, "٢٠ ÷ ٢ = ١٠", "easy"]]'></textarea>
      <div class="row" style="margin-top:8px">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
          <input type="checkbox" id="premium" checked style="width:auto;min-height:auto"> للمشتركين فقط
        </label>
        <button onclick="previewBatch()">معاينة</button>
        <button class="main" onclick="addQuestions()">استيراد الأسئلة</button>
      </div>
      <div id="json-preview"></div>
    </details>

    <div class="box">
      <div class="row" style="margin-bottom:10px">
        <h3>الأسئلة السحابية (${ar(filtered.length)})</h3>
        <input style="max-width:260px" placeholder="بحث في نص السؤال..." value="${esc(qSearch)}" onchange="qSearch=this.value;questions()">
      </div>
      ${
        filtered.length
          ? table(
              ['المهارة', 'السؤال', 'النوع', 'إجراءات'],
              filtered.map((q) => [
                `<small>${esc((SKILLS[q.skill] || {}).name || q.skill)}</small>`,
                esc(q.q),
                q.premium ? '<span class="badge medium">مدفوع</span>' : '<span class="badge easy">مجاني</span>',
                `<div class="admin-actions">
                  <button onclick="toggleQuestionPremium(${q.id},${!q.premium})">${q.premium ? 'جعله مجاني' : 'جعله مدفوع'}</button>
                  <button onclick="removeQuestion(${q.id})">حذف</button>
                </div>`
              ])
            )
          : '<p><small>لا توجد أسئلة سحابية بعد.</small></p>'
      }
    </div>`;
}

// ===== الإضافة السريعة: نص عادي أو صفوف منسوخة من Excel =====
const answerIndex = (v) => {
  const t = String(v || '').trim().replace(/[١-٤]/g, (d) => '١٢٣٤'.indexOf(d) + 1);
  const i = ['أ', 'ب', 'ج', 'د'].indexOf(t === 'ا' ? 'أ' : t);
  return i >= 0 ? i : ['1', '2', '3', '4'].indexOf(t);
};

function parseQuick(text) {
  const rows = [];
  const errors = [];
  const add = (q, opts, ans, exp) => {
    const n = rows.length + errors.length + 1;
    if (!q || opts.length !== 4 || opts.some((x) => !x)) errors.push(`السؤال ${ar(n)}: لازم نص و٤ اختيارات`);
    else if (ans < 0) errors.push(`السؤال ${ar(n)}: حدد إجابة صحيحة واحدة`);
    else if (new Set(opts).size !== 4) errors.push(`السؤال ${ar(n)}: فيه اختيارات مكررة`);
    else rows.push({ q, opts, ans, exp });
  };
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return { rows, errors };
  if (clean.includes('\t')) {
    // Excel: السؤال | أ | ب | ج | د | الإجابة | الشرح
    clean.split('\n').filter((l) => l.trim()).forEach((line) => {
      const c = line.split('\t').map((x) => x.trim());
      add(c[0], c.slice(1, 5), answerIndex(c[5]), c[6] || '');
    });
  } else {
    clean.split(/\n\s*\n/).forEach((block) => {
      let lines = block.split('\n').map((x) => x.trim()).filter(Boolean);
      const exp = lines.filter((l) => /^الشرح\s*:|^شرح\s*:/.test(l)).map((l) => l.slice(l.indexOf(':') + 1).trim()).join(' ');
      lines = lines.filter((l) => !/^الشرح\s*:|^شرح\s*:/.test(l));
      if (lines.length < 5) return add('', [], -1, '');
      const marked = [];
      const opts = lines.slice(-4).map((l, i) => {
        if (l.startsWith('*') || l.endsWith('*')) marked.push(i);
        return l.replace(/^\*|\*$/g, '').trim().replace(/^[أبجد]\s*[)\-.]\s+/, '');
      });
      add(lines.slice(0, -4).join(' '), opts, marked.length === 1 ? marked[0] : -1, exp);
    });
  }
  return { rows, errors };
}

function previewQuick() {
  const { rows, errors } = parseQuick($('quick').value);
  $('quick-preview').innerHTML = `
    <p><b>جاهز للنشر: ${ar(rows.length)}</b>${errors.length ? ` · <span style="color:var(--nol)">يحتاج تصحيح: ${ar(errors.length)}</span>` : ''}</p>
    ${errors.map((e) => `<div style="color:var(--nol)">${esc(e)}</div>`).join('')}
    ${rows.map((r) => `<div style="margin-top:8px"><b>${esc(r.q)}</b><br><small>الإجابة: ${esc(r.opts[r.ans])}${r.exp ? ' · الشرح: ' + esc(r.exp) : ''}</small></div>`).join('')}`;
}

let publishing = false;
async function publishQuick() {
  const { rows, errors } = parseQuick($('quick').value);
  if (errors.length || !rows.length) {
    previewQuick();
    return toast(errors.length ? 'صحّح الأخطاء أولًا.' : 'الصق الأسئلة أولًا.');
  }
  if (publishing) return;
  publishing = true;
  const extra = { skill: +$('quick-skill').value, diff: $('quick-diff').value, premium: $('quick-prem').checked };
  const { error } = await sb.from('questions').insert(rows.map((r) => ({ ...r, ...extra })));
  publishing = false;
  if (error) return toast(error.message);
  toast(`تم نشر ${ar(rows.length)} سؤال.`);
  questions();
}

async function addSingleQuestion() {
  const q = $('q-text').value.trim();
  const opts = [0, 1, 2, 3].map((i) => $('q-o' + i).value.trim());
  const exp = $('q-exp').value.trim();
  if (!q || opts.some((x) => !x)) return toast('املأ نص السؤال وجميع الاختيارات الأربعة.');
  const row = {
    skill: +$('q-skill').value,
    q,
    opts,
    ans: +$('q-ans').value,
    exp,
    diff: $('q-diff').value,
    premium: $('q-prem').checked
  };
  const { error } = await sb.from('questions').insert([row]);
  if (error) return toast(error.message);
  toast('تم نشر السؤال بنجاح.');
  questions();
}

async function toggleQuestionPremium(id, nextPrem) {
  const { error } = await sb.from('questions').update({ premium: nextPrem }).eq('id', id);
  toast(error ? error.message : 'تم تحديث حالة السؤال.');
  questions();
}

// يقبل الصيغة الجديدة (كائنات) والقديمة (مصفوفات)
function parseBatch() {
  const text = $('json').value.trim().replace(/^```(json)?|```$/g, '');
  return JSON.parse(text).map((x) => {
    const r = Array.isArray(x) ? { skill: x[0], q: x[1], opts: x[2], ans: x[3], exp: x[4], diff: x[5] } : x;
    const row = {
      skill: r.skill,
      q: r.q,
      opts: Array.isArray(r.opts) ? r.opts.map(String) : String(r.opts || '').split('|'),
      ans: r.ans,
      exp: r.exp || '',
      diff: ['easy', 'medium', 'hard'].includes(r.diff) ? r.diff : 'medium'
    };
    if (r.svg) row.svg = cleanSvg(r.svg) || 'INVALID';
    return row;
  });
}
const rowError = (r) =>
  !r.q || r.opts.length !== 4 || ![0, 1, 2, 3].includes(r.ans) || !SKILLS.some((s) => s.id === r.skill) || r.svg === 'INVALID';

function previewBatch() {
  let rows;
  try {
    rows = parseBatch();
  } catch (e) {
    $('json-preview').innerHTML = '<p>صيغة JSON غير صحيحة.</p>';
    return;
  }
  $('json-preview').innerHTML = rows
    .map((r, n) => {
      const flag = rowError(r) ? 'فيه خطأ' : r.exp.startsWith('[راجع]') ? 'يحتاج مراجعة' : '';
      return `<div class="box q-card" style="margin-top:10px">
        <small>سؤال ${ar(n + 1)} · ${esc((SKILLS.find((s) => s.id === r.skill) || {}).name || '؟')} ${flag ? `<b style="color:var(--nol)">· ${flag}</b>` : ''}</small>
        <div class="q-text" style="white-space:pre-line">${esc(r.q)}</div>
        ${r.svg && r.svg !== 'INVALID' ? r.svg : ''}
        <div class="opts">${r.opts.map((o, i) => `<div class="opt ${i === r.ans ? 'ok' : ''}"><b>${['أ', 'ب', 'ج', 'د'][i] || ''}</b><span>${esc(o)}</span></div>`).join('')}</div>
        <small>${esc(r.exp)}</small>
      </div>`;
    })
    .join('');
}

let importing = false;
async function addQuestions() {
  if (importing) return;
  let rows;
  try {
    rows = parseBatch();
  } catch (e) {
    return toast('صيغة JSON غير صحيحة.');
  }
  const bad = rows.findIndex(rowError);
  if (bad >= 0) return toast(`السؤال رقم ${ar(bad + 1)} ناقص أو به خطأ.`);
  const premium = $('premium').checked;
  importing = true;
  const { error } = await sb.from('questions').insert(rows.map((r) => ({ ...r, premium })));
  importing = false;
  if (error) return toast(error.message);
  toast(`تمت إضافة ${ar(rows.length)} سؤالًا.`);
  questions();
}

async function removeQuestion(id) {
  if (!confirm('حذف هذا السؤال نهائيًا؟')) return;
  const { error } = await sb.from('questions').delete().eq('id', id);
  toast(error ? error.message : 'تم الحذف.');
  questions();
}

function qLabel(qid) {
  const local = BASE_QUESTIONS.find((x) => x.id === qid);
  if (local) return `${esc(qid)} — <small>${esc(local.q.slice(0, 60))}...</small>`;
  return esc(qid);
}

async function stats() {
  const views = [
    ['returning_students', 'الرجوع أسبوعيًا', ['الأسبوع', 'الأجهزة', 'عادوا لاحقًا']],
    ['hardest_questions', 'أكثر الأسئلة غلطًا (١٠ محاولات فأكثر)', ['السؤال', 'المحاولات', 'نسبة الخطأ']],
    ['quit_points', 'أكثر الأسئلة خروجًا عندها', ['السؤال', 'مرات الخروج']]
  ];
  let html = '';
  for (const [view, title, cols] of views) {
    const { data, error } = await sb.from(view).select('*').limit(20);
    if (error) return toast(error.message);
    html += `<div class="box"><h3>${title}</h3>`;
    if (data && data.length) {
      html += table(
        cols,
        data.map((r) => {
          const vals = Object.entries(r).map(([k, v]) => {
            if (k === 'qid') return qLabel(v);
            if (k === 'week') return esc(String(v).slice(0, 10));
            if (k === 'wrong_pct') return ar(v) + '٪';
            return ar(v);
          });
          return vals;
        })
      );
    } else {
      html += '<p style="margin:6px 0 0"><small>لا توجد بيانات كافية بعد.</small></p>';
    }
    html += '</div>';
  }
  $('view').innerHTML = html;
}

start();
