-- 019: 관리자가 일반 회원을 탈퇴 처리
-- 대상 계정(auth.users)을 지우면 010과 같이 public.users → reports, point_ledger, facility_checkins가 함께 지워진다.
-- 후원 예산 지급 기록(sponsor_transactions)은 point_id만 비워지고 남으므로 예산 숫자는 변하지 않는다.
-- 제한: 본인은 여기서 지울 수 없음(마이페이지 탈퇴 사용), 관리자 계정은 먼저 일반 회원으로 바꾼 뒤에만 가능.
-- 처리 기록은 admin_actions에 남긴다(지운 회원의 닉네임·이메일 앞 3글자만).
-- 사진(Storage)은 SQL로 지울 수 없어 화면이 Storage API로 먼저 지우도록 관리자 삭제 권한을 추가한다.
-- 만든 날: 2026-12-02

create function public.admin_delete_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target record;
begin
  if not public.is_admin() then
    raise exception 'admin: 관리자만 할 수 있어요.' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'admin: 회원을 확인해 주세요.' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'admin: 본인 계정은 마이페이지에서 탈퇴해 주세요.' using errcode = 'P0001';
  end if;

  -- 권한 변경(013)과 같은 잠금: 지우는 사이에 관리자로 바뀌지 않게 한다
  perform pg_advisory_xact_lock(hashtext('barunjari:admin-roles'));

  select u.id, u.nickname, u.is_admin, a.email into target
  from public.users u join auth.users a on a.id = u.id
  where u.id = p_user_id
  for update of u;
  if target.id is null then
    raise exception 'admin: 회원을 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if target.is_admin then
    raise exception 'admin: 관리자 계정은 먼저 일반 회원으로 바꾼 뒤 탈퇴시킬 수 있어요.' using errcode = 'P0001';
  end if;

  insert into public.admin_actions (admin_id, action, target_type, target_id, detail)
  values (auth.uid(), 'member_delete', 'member', p_user_id::text,
          jsonb_build_object('nickname', target.nickname, 'email', left(split_part(target.email, '@', 1), 3) || '***'));

  delete from auth.users where id = p_user_id;
end;
$$;

revoke execute on function public.admin_delete_member(uuid) from public, anon;
grant execute on function public.admin_delete_member(uuid) to authenticated;

-- 관리자는 탈퇴시킬 회원의 사진을 지울 수 있다
create policy "report-photos: 관리자 삭제" on storage.objects
  for delete to authenticated
  using (bucket_id = 'report-photos' and public.is_admin());
