-- الزبده: حذف حساب Supabase Auth من لوحة الإدارة
-- شغّل هذا الملف مرة واحدة في Supabase Dashboard > SQL Editor بصلاحية مالك قاعدة البيانات.
-- يجب أن تكون الجداول التابعة مرتبطة بـ auth.users(id) مع ON DELETE CASCADE
-- حتى تُحذف بياناتها التابعة تلقائيًا. إذا منع FK الحذف فستفشل العملية ولن تعرض اللوحة نجاحًا.

create or replace function public.delete_user_account(target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  caller_role text;
  deleted_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select p.role
    into caller_role
    from public.profiles p
   where p.id = auth.uid();

  if caller_role is distinct from 'admin' then
    raise exception 'Only admins can delete accounts';
  end if;

  if target_id is null then
    raise exception 'Target account is required';
  end if;

  if target_id = auth.uid() then
    raise exception 'You cannot delete your own admin account';
  end if;

  delete from auth.users where id = target_id;
  get diagnostics deleted_count = row_count;

  if deleted_count = 0 then
    raise exception 'Auth user not found; no account was deleted';
  end if;

  return true;
end;
$$;

revoke all on function public.delete_user_account(uuid) from public;
grant execute on function public.delete_user_account(uuid) to authenticated;
