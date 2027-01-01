const SB_URL = 'https://nlqmmcvechwzqywsufbh.supabase.co';
const SB_KEY = 'sb_publishable__VUQakl9fCaSKxoUXHRYXw_1xZZO14J';
// يُقرأ قبل إنشاء العميل لأنه يمسح الرابط بعد قراءته
const IS_RECOVERY = location.hash.includes('type=recovery');
// الجلسة محفوظة على الجهاز حتى يسجّل المستخدم خروجه
const sb = SB_URL && SB_KEY && window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;
