-- Canonical mapping lives on existing branches; verified values are configured
-- separately. No historical Show, approval, invoice or notification is modified.
set lock_timeout = '5s';
alter table public.branches
 add column if not exists kiot_branch_id text,
 add column if not exists kiot_branch_name text;
create unique index if not exists branches_kiot_branch_id_unique
 on public.branches(kiot_branch_id) where kiot_branch_id is not null;

create or replace function public.enforce_teaching_show_branch_mapping()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
 mapped_id text;
 mapped_name text;
 pt_branch text;
begin
 if new.item_type is distinct from 'teaching_show' then
  return new;
 end if;
 -- Existing mismatched records remain untouched for deliberate reconciliation.
 -- Status/approval/invoice-only updates must not be blocked or rewritten.
 if tg_op = 'UPDATE' then
  if old.item_type is not distinct from new.item_type
   and old.branch_id is not distinct from new.branch_id
   and old.kiot_branch_id is not distinct from new.kiot_branch_id
   and old.branch_name is not distinct from new.branch_name then
   return new;
  end if;
 end if;
 select b.id::text, b.kiot_branch_name into mapped_id, mapped_name
 from public.branches b
 where b.kiot_branch_id = new.kiot_branch_id
 limit 1;
 if mapped_id is null or nullif(trim(mapped_name), '') is null then
  raise exception using errcode = '23514',
   message = 'Cơ sở Kiot chưa được mapping trong CRM. Vui lòng tải lại và chọn đúng cơ sở; không tự chuyển sang cơ sở khác.';
 end if;
 if new.branch_id is distinct from mapped_id then
  raise exception using errcode = '23514',
   message = 'UUID cơ sở CRM không khớp cơ sở Kiot. Vui lòng tải lại trang và chọn lại cơ sở Kiot đúng với Show.';
 end if;
 -- Existing RLS handles admin/manager ownership and scope. PT branch-changing
 -- writes additionally stay on the primary branch, never stale extra scopes.
 if auth.uid() is not null and public.akc_profile_role() = 'pt' then
  select p.branch_id::text into pt_branch from public.profiles p
   where p.id = auth.uid() limit 1;
  if new.branch_id is distinct from pt_branch then
   raise exception using errcode = '42501',
    message = 'PT chỉ được đăng ký Show tại cơ sở được phân quyền của mình.';
  end if;
 end if;
 new.branch_name := mapped_name;
 return new;
end;
$$;
revoke all on function public.enforce_teaching_show_branch_mapping() from public, anon, authenticated;
drop trigger if exists teaching_show_branch_mapping_guard on public.pt_checklists;
create trigger teaching_show_branch_mapping_guard
 before insert or update of branch_id, branch_name, kiot_branch_id, item_type
 on public.pt_checklists
 for each row execute function public.enforce_teaching_show_branch_mapping();
