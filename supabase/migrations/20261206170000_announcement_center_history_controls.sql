-- Allow centre-only announcements to be acknowledged, dismissed and clicked.
-- Actions remain bound to the signed-in active student and announcement audience.

create or replace function public.student_acknowledge_announcement(p_announcement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id bigint;
  v_class text;
  v_announcement public.announcements%rowtype;
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  v_student_id := public.current_student_id();
  select class_group into v_class from public.students
  where id=v_student_id and lower(coalesce(role,'student')) <> 'admin'
    and activated is true and archived_at is null;
  if not found then raise insufficient_privilege using message = 'Active student account required'; end if;

  select * into v_announcement from public.announcements a
  where a.id=p_announcement_id and a.show_in_center is true
    and (a.target_type='all'
      or (a.target_type='classes' and v_class=any(a.target_classes))
      or (a.target_type='students' and v_student_id=any(a.target_student_ids)));
  if not found or v_announcement.require_acknowledgement is not true then
    return jsonb_build_object('success',false,'reason','not_available');
  end if;

  insert into public.announcement_student_state(announcement_id,student_id,acknowledged_at)
  values(p_announcement_id,v_student_id,now())
  on conflict(announcement_id,student_id) do update
    set acknowledged_at=coalesce(public.announcement_student_state.acknowledged_at,excluded.acknowledged_at),
        updated_at=now();
  return jsonb_build_object('success',true);
end;
$function$;

create or replace function public.student_dismiss_announcement(p_announcement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id bigint;
  v_class text;
  v_announcement public.announcements%rowtype;
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  v_student_id := public.current_student_id();
  select class_group into v_class from public.students
  where id=v_student_id and lower(coalesce(role,'student')) <> 'admin'
    and activated is true and archived_at is null;
  if not found then raise insufficient_privilege using message = 'Active student account required'; end if;

  select * into v_announcement from public.announcements a
  where a.id=p_announcement_id and a.show_in_center is true
    and (a.target_type='all'
      or (a.target_type='classes' and v_class=any(a.target_classes))
      or (a.target_type='students' and v_student_id=any(a.target_student_ids)));
  if not found or v_announcement.allow_dismiss is not true then
    return jsonb_build_object('success',false,'reason','not_available');
  end if;

  insert into public.announcement_student_state(announcement_id,student_id,dismissed_at)
  values(p_announcement_id,v_student_id,now())
  on conflict(announcement_id,student_id) do update
    set dismissed_at=coalesce(public.announcement_student_state.dismissed_at,excluded.dismissed_at),
        updated_at=now();
  return jsonb_build_object('success',true);
end;
$function$;

create or replace function public.student_track_announcement_click(p_announcement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id bigint;
  v_class text;
  v_announcement public.announcements%rowtype;
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  v_student_id := public.current_student_id();
  select class_group into v_class from public.students
  where id=v_student_id and lower(coalesce(role,'student')) <> 'admin'
    and activated is true and archived_at is null;
  if not found then raise insufficient_privilege using message = 'Active student account required'; end if;

  select * into v_announcement from public.announcements a
  where a.id=p_announcement_id and a.link_url is not null and btrim(a.link_url)<>''
    and (a.target_type='all'
      or (a.target_type='classes' and v_class=any(a.target_classes))
      or (a.target_type='students' and v_student_id=any(a.target_student_ids)));
  if not found then return jsonb_build_object('success',false); end if;

  insert into public.announcement_student_state(announcement_id,student_id,click_count,last_clicked_at)
  values(p_announcement_id,v_student_id,1,now())
  on conflict(announcement_id,student_id) do update
    set click_count=public.announcement_student_state.click_count+1,
        last_clicked_at=now(),updated_at=now();
  return jsonb_build_object('success',true);
end;
$function$;

revoke all on function public.student_acknowledge_announcement(uuid) from public, anon;
revoke all on function public.student_dismiss_announcement(uuid) from public, anon;
revoke all on function public.student_track_announcement_click(uuid) from public, anon;
grant execute on function public.student_acknowledge_announcement(uuid) to authenticated;
grant execute on function public.student_dismiss_announcement(uuid) to authenticated;
grant execute on function public.student_track_announcement_click(uuid) to authenticated;
