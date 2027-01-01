const SB_URL = 'https://nlqmmcvechwzqywsufbh.supabase.co';
const SB_KEY = 'sb_publishable__VUQakl9fCaSKxoUXHRYXw_1xZZO14J';
const sb = SB_URL && SB_KEY && window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, { auth: { storage: window.sessionStorage } }) : null;
// الجلسة تنتهي بإغلاق التبويب، ونمسح الجلسة القديمة المحفوظة على الجهاز
try { localStorage.removeItem('sb-nlqmmcvechwzqywsufbh-auth-token'); } catch (e) {}
