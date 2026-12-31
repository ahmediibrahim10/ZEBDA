const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const say = (t) => ($('msg').textContent = t);
const table = (head, rows) => `<div class="scroll"><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;

async function start() {
  if (!sb) return say('املأ config.js أولًا.');
  const { data } = await sb.auth.getSession();
  if (!data.session) return say('سجّل الدخول من إعدادات الموقع ثم ارجع هنا.');
  const me = await sb.from('profiles').select('role').eq('id', data.session.user.id).single();
  if (me.data?.role !== 'admin') return say('هذا الحساب ليس أدمن.');
  $('nav').hidden = false;
  students();
}

async function students(search = '') {
  let req = sb.from('profiles').select('*', { count: 'exact' }).order('student_no', { ascending: false }).limit(100);
  const q = search.trim();
  const no = q.match(/^(?:zb-?)?(\d+)$/i);
  if (no) req = req.eq('student_no', no[1]);
  else if (q) req = req.ilike(q.includes('@') ? 'email' : 'name', `%${q}%`);
  const { data, count, error } = await req;
  if (error) return say(error.message);
  const list = data || [];
  const prog = list.length ? await sb.from('user_progress').select('user_id,data,updated').in('user_id', list.map((u) => u.id)) : { data: [] };
  const by = Object.fromEntries((prog.data || []).map((p) => [p.user_id, p]));
  const info = (id) => {
    const row = by[id];
    let v = [];
    try {
      const raw = row?.data?.qd2;
      const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
      v = Object.values(parsed || {});
    } catch (e) {}
    const ok = v.filter((x) => x === 1).length;
    return [v.length, v.length ? Math.round((100 * ok) / v.length) + '%' : '—', row?.updated ? String(row.updated).slice(0, 10) : '—'];
  };
  $('view').innerHTML = `<p>عدد الحسابات: ${count}</p><input id="s" placeholder="بحث: ZB-1001 أو اسم أو إيميل" onchange="students(this.value)">` +
    table(['الرقم', 'الاسم', 'الإيميل', 'محلول', 'الدقة', 'آخر نشاط', 'مشترك حتى', 'تفعيل'], list.map((u) => [
      'ZB-' + u.student_no, esc(u.name || '—'), esc(u.email), ...info(u.id), esc(u.paid_until || '—'),
      `<button onclick="grant('${u.id}',30)">+شهر</button> <button onclick="grant('${u.id}',0)">إلغاء</button>`]));
}
async function grant(id, days) {
  if (!confirm(days ? 'تفعيل ٣٠ يومًا؟' : 'إلغاء الاشتراك؟')) return;
  let paid_until = null;
  if (days) {
    const { data } = await sb.from('profiles').select('paid_until').eq('id', id).single();
    const from = Math.max(Date.now(), data?.paid_until ? Date.parse(data.paid_until) : 0);
    paid_until = new Date(from + days * 864e5).toISOString().slice(0, 10);
  }
  const { error } = await sb.from('profiles').update({ paid_until }).eq('id', id);
  say(error ? error.message : 'تم.');
  students();
}

async function questions() {
  const { data, error } = await sb.from('questions').select('*').order('id', { ascending: false }).limit(100);
  if (error) return say(error.message);
  $('view').innerHTML = `<p>إضافة أسئلة (JSON): [[رقم المهارة, "السؤال", "أ|ب|ج|د", رقم الإجابة من 0, "الشرح", "easy"], ...]</p>
    <textarea id="json" dir="ltr"></textarea>
    <label><input type="checkbox" id="premium" checked> للمشتركين فقط</label> <button onclick="addQuestions()">إضافة</button>` +
    table(['السؤال', 'النوع', ''], data.map((q) => [esc(q.q), q.premium ? 'مدفوع' : 'مجاني', `<button onclick="removeQuestion(${q.id})">حذف</button>`]));
}
async function addQuestions() {
  try {
    const rows = JSON.parse($('json').value).map(([skill, q, opts, ans, exp, diff]) =>
      ({ skill, q, opts: opts.split('|'), ans, exp, diff: diff || 'medium', premium: $('premium').checked }));
    const { error } = await sb.from('questions').insert(rows);
    if (error) return say(error.message);
    say(`تمت إضافة ${rows.length}`);
    questions();
  } catch (e) {
    say('صيغة JSON غير صحيحة.');
  }
}
async function removeQuestion(id) {
  if (!confirm('حذف السؤال؟')) return;
  const { error } = await sb.from('questions').delete().eq('id', id);
  say(error ? error.message : 'تم الحذف.');
  questions();
}

async function stats() {
  const views = [['returning_students', 'الرجوع أسبوعيًا'], ['hardest_questions', 'أكثر الأسئلة غلطًا'], ['quit_points', 'نقاط الخروج']];
  let html = '';
  for (const [view, title] of views) {
    const { data, error } = await sb.from(view).select('*').limit(20);
    if (error) return say(error.message);
    html += `<h3>${title}</h3>` + (data.length ? table(Object.keys(data[0]), data.map((r) => Object.values(r).map(esc))) : '<p>لا بيانات بعد.</p>');
  }
  $('view').innerHTML = html;
}
start();