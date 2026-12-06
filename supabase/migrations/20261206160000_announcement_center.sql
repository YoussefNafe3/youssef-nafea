-- Announcement Center: per-student ticker impressions, history, acknowledgement and admin controls.
-- All client access is through authenticated, permission-checked RPC functions.
-- Raw tables are intentionally not granted to browser roles.

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 140),
  message text not null check (char_length(btrim(message)) between 2 and 700),
  announcement_type text not null default 'announcement'
    check (announcement_type in ('urgent','announcement','new','reminder','success')),
  priority smallint not null default 5 check (priority between 1 and 10),
  is_active boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  show_in_ticker boolean not null default true,
  show_in_center boolean not null default true,
  display_pages text[] not null default array['*']::text[],
  target_type text not null default 'all'
    check (target_type in ('all','classes','students')),
  target_classes text[] not null default '{}'::text[],
  target_student_ids bigint[] not null default '{}'::bigint[],
  max_impressions integer not null default 3 check (max_impressions between 0 and 1000),
  display_duration_seconds smallint not null default 12 check (display_duration_seconds between 4 and 120),
  repeat_interval_minutes integer not null default 0 check (repeat_interval_minutes between 0 and 10080),
  allow_dismiss boolean not null default true,
  require_acknowledgement boolean not null default false,
  link_url text,
  link_label text not null default 'عرض التفاصيل' check (char_length(link_label) between 1 and 40),
  created_by bigint references public.students(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_end_after_start check (ends_at is null or ends_at > starts_at),
  constraint announcements_display_pages_not_empty check (cardinality(display_pages) > 0),
  constraint announcements_target_payload check (
    (target_type = 'all' and cardinality(target_classes) = 0 and cardinality(target_student_ids) = 0)
    or (target_type = 'classes' and cardinality(target_classes) > 0 and cardinality(target_student_ids) = 0)
    or (target_type = 'students' and cardinality(target_student_ids) > 0 and cardinality(target_classes) = 0)
  ),
  constraint announcements_link_safe check (
    link_url is null or btrim(link_url) = ''
    or ((left(btrim(link_url), 1) = '/' and left(btrim(link_url), 2) <> '//')
        or btrim(link_url) ~* '^https://')
  )
);

create table if not exists public.announcement_student_state (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  student_id bigint not null references public.students(id) on delete cascade,
  impression_count integer not null default 0 check (impression_count >= 0),
  first_impression_at timestamptz,
  last_impression_at timestamptz,
  click_count integer not null default 0 check (click_count >= 0),
  last_clicked_at timestamptz,
  acknowledged_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (announcement_id, student_id)
);

create table if not exists public.announcement_impressions (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  student_id bigint not null references public.students(id) on delete cascade,
  display_token uuid not null,
  page_key text not null,
  displayed_at timestamptz not null default now(),
  unique (announcement_id, student_id, display_token)
);

create index if not exists announcements_active_schedule_idx
  on public.announcements (is_active, starts_at, ends_at, priority desc, created_at desc);
create index if not exists announcements_target_classes_gin_idx
  on public.announcements using gin (target_classes);
create index if not exists announcements_target_students_gin_idx
  on public.announcements using gin (target_student_ids);
create index if not exists announcement_state_student_idx
  on public.announcement_student_state (student_id, last_impression_at desc);
create index if not exists announcement_impressions_announcement_idx
  on public.announcement_impressions (announcement_id, displayed_at desc);
create index if not exists announcement_impressions_student_idx
  on public.announcement_impressions (student_id, displayed_at desc);

alter table public.announcements enable row level security;
alter table public.announcement_student_state enable row level security;
alter table public.announcement_impressions enable row level security;

revoke all on table public.announcements from anon, authenticated;
revoke all on table public.announcement_student_state from anon, authenticated;
revoke all on table public.announcement_impressions from anon, authenticated;

comment on table public.announcements is
  'Admin-managed student announcements. Browser roles access this data only through permission-checked RPC functions.';
comment on table public.announcement_student_state is
  'Per-student announcement counters and acknowledgement/dismissal state.';
comment on table public.announcement_impressions is
  'Idempotent impression events; one token per actual ticker display.';

create or replace function public.admin_list_announcements()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if not public.has_admin_permission('announcements') then
    raise insufficient_privilege using message = 'Announcement management permission required';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.priority desc, x.created_at desc), '[]'::jsonb)
    into v_result
  from (
    select
      a.*,
      (select count(*) from public.announcement_impressions i where i.announcement_id = a.id) as total_impressions,
      (select count(distinct i.student_id) from public.announcement_impressions i where i.announcement_id = a.id) as students_reached,
      (select coalesce(sum(s.click_count), 0) from public.announcement_student_state s where s.announcement_id = a.id) as total_clicks,
      (select count(*) from public.announcement_student_state s where s.announcement_id = a.id and s.acknowledged_at is not null) as acknowledged_count,
      (select count(*) from public.announcement_student_state s where s.announcement_id = a.id and s.dismissed_at is not null) as dismissed_count
    from public.announcements a
  ) x;

  return v_result;
end;
$function$;

create or replace function public.admin_list_announcement_students(p_search text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
  v_search text := left(btrim(coalesce(p_search, '')), 100);
begin
  if not public.has_admin_permission('announcements') then
    raise insufficient_privilege using message = 'Announcement management permission required';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'full_name', s.full_name,
    'phone', s.phone,
    'class_group', s.class_group
  ) order by s.full_name nulls last, s.id), '[]'::jsonb)
  into v_result
  from (
    select id, full_name, phone, class_group
    from public.students
    where lower(coalesce(role, 'student')) <> 'admin'
      and activated is true
      and archived_at is null
      and (
        v_search = ''
        or coalesce(full_name, '') ilike '%' || v_search || '%'
        or coalesce(phone, '') ilike '%' || v_search || '%'
      )
    order by full_name nulls last, id
    limit 1000
  ) s;

  return v_result;
end;
$function$;

create or replace function public.admin_save_announcement(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_title text;
  v_message text;
  v_type text;
  v_target_type text;
  v_classes text[] := '{}'::text[];
  v_students bigint[] := '{}'::bigint[];
  v_pages text[] := '{}'::text[];
  v_display_scope text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_max_impressions integer;
  v_duration integer;
  v_repeat integer;
  v_priority integer;
  v_link text;
  v_link_label text;
  v_active boolean;
  v_show_ticker boolean;
  v_show_center boolean;
  v_allow_dismiss boolean;
  v_require_ack boolean;
begin
  if not public.has_admin_permission('announcements') then
    raise insufficient_privilege using message = 'Announcement management permission required';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise invalid_parameter_value using message = 'Invalid announcement payload';
  end if;

  v_title := btrim(coalesce(p_payload ->> 'title', ''));
  v_message := btrim(coalesce(p_payload ->> 'message', ''));
  v_type := coalesce(p_payload ->> 'announcement_type', 'announcement');
  v_target_type := coalesce(p_payload ->> 'target_type', 'all');
  v_display_scope := coalesce(p_payload ->> 'display_scope', 'all_pages');
  v_starts_at := coalesce(nullif(p_payload ->> 'starts_at', '')::timestamptz, now());
  v_ends_at := nullif(p_payload ->> 'ends_at', '')::timestamptz;
  v_max_impressions := coalesce(nullif(p_payload ->> 'max_impressions', '')::integer, 3);
  v_duration := coalesce(nullif(p_payload ->> 'display_duration_seconds', '')::integer, 12);
  v_repeat := coalesce(nullif(p_payload ->> 'repeat_interval_minutes', '')::integer, 0);
  v_priority := coalesce(nullif(p_payload ->> 'priority', '')::integer, 5);
  v_link := nullif(btrim(coalesce(p_payload ->> 'link_url', '')), '');
  v_link_label := coalesce(nullif(btrim(p_payload ->> 'link_label'), ''), 'عرض التفاصيل');
  v_active := coalesce((p_payload ->> 'is_active')::boolean, true);
  v_show_ticker := coalesce((p_payload ->> 'show_in_ticker')::boolean, true);
  v_show_center := coalesce((p_payload ->> 'show_in_center')::boolean, true);
  v_allow_dismiss := coalesce((p_payload ->> 'allow_dismiss')::boolean, true);
  v_require_ack := coalesce((p_payload ->> 'require_acknowledgement')::boolean, false);

  if char_length(v_title) not between 2 and 140 or char_length(v_message) not between 2 and 700 then
    raise invalid_parameter_value using message = 'Title or message length is invalid';
  end if;
  if v_type not in ('urgent','announcement','new','reminder','success') then
    raise invalid_parameter_value using message = 'Invalid announcement type';
  end if;
  if v_target_type not in ('all','classes','students') then
    raise invalid_parameter_value using message = 'Invalid target type';
  end if;
  if v_display_scope not in ('all_pages','selected_pages') then
    raise invalid_parameter_value using message = 'Invalid display scope';
  end if;
  if v_ends_at is not null and v_ends_at <= v_starts_at then
    raise invalid_parameter_value using message = 'End date must be after start date';
  end if;
  if v_max_impressions not between 0 and 1000 or v_duration not between 4 and 120
     or v_repeat not between 0 and 10080 or v_priority not between 1 and 10 then
    raise invalid_parameter_value using message = 'Announcement display settings are out of range';
  end if;
  if char_length(v_link_label) not between 1 and 40 then
    raise invalid_parameter_value using message = 'Link label is too long';
  end if;
  if v_link is not null and not (
    (left(v_link, 1) = '/' and left(v_link, 2) <> '//')
    or v_link ~* '^https://'
  ) then
    raise invalid_parameter_value using message = 'Only internal links or HTTPS links are allowed';
  end if;

  if v_display_scope = 'all_pages' then
    v_pages := array['*']::text[];
  else
    select coalesce(array_agg(distinct value), '{}'::text[])
      into v_pages
    from jsonb_array_elements_text(coalesce(p_payload -> 'display_pages', '[]'::jsonb)) as t(value);
    if cardinality(v_pages) = 0
       or exists (
         select 1 from unnest(v_pages) p
         where p not in ('dashboard.html','courses.html','videos.html','practice.html','online-exams.html','results.html','files.html','booking.html','physics-surprise.html')
       ) then
      raise invalid_parameter_value using message = 'Choose one or more valid student pages';
    end if;
  end if;

  if v_target_type = 'classes' then
    select coalesce(array_agg(distinct value), '{}'::text[])
      into v_classes
    from jsonb_array_elements_text(coalesce(p_payload -> 'target_classes', '[]'::jsonb)) as t(value);
    if cardinality(v_classes) = 0
       or exists (select 1 from unnest(v_classes) c where c not in ('first_science','third_biology','third_geology')) then
      raise invalid_parameter_value using message = 'Choose at least one valid class';
    end if;
  elsif v_target_type = 'students' then
    select coalesce(array_agg(distinct value::bigint), '{}'::bigint[])
      into v_students
    from jsonb_array_elements_text(coalesce(p_payload -> 'target_student_ids', '[]'::jsonb)) as t(value);
    if cardinality(v_students) = 0 then
      raise invalid_parameter_value using message = 'Choose at least one student';
    end if;
    if (
      select count(*) from public.students s
      where s.id = any(v_students)
        and lower(coalesce(s.role, 'student')) <> 'admin'
        and s.activated is true and s.archived_at is null
    ) <> cardinality(v_students) then
      raise invalid_parameter_value using message = 'One or more selected students are no longer active';
    end if;
  end if;

  if v_show_ticker is false and v_show_center is false then
    raise invalid_parameter_value using message = 'Enable the ticker or the announcement center';
  end if;

  if nullif(p_payload ->> 'id', '') is not null then
    v_id := (p_payload ->> 'id')::uuid;
    update public.announcements
    set title = v_title,
        message = v_message,
        announcement_type = v_type,
        priority = v_priority::smallint,
        is_active = v_active,
        starts_at = v_starts_at,
        ends_at = v_ends_at,
        show_in_ticker = v_show_ticker,
        show_in_center = v_show_center,
        display_pages = v_pages,
        target_type = v_target_type,
        target_classes = v_classes,
        target_student_ids = v_students,
        max_impressions = v_max_impressions,
        display_duration_seconds = v_duration::smallint,
        repeat_interval_minutes = v_repeat,
        allow_dismiss = v_allow_dismiss,
        require_acknowledgement = v_require_ack,
        link_url = v_link,
        link_label = v_link_label,
        updated_at = now()
    where id = v_id
    returning id into v_id;
    if v_id is null then
      raise no_data_found using message = 'Announcement not found';
    end if;
  else
    insert into public.announcements (
      title, message, announcement_type, priority, is_active, starts_at, ends_at,
      show_in_ticker, show_in_center, display_pages, target_type, target_classes,
      target_student_ids, max_impressions, display_duration_seconds,
      repeat_interval_minutes, allow_dismiss, require_acknowledgement,
      link_url, link_label, created_by
    ) values (
      v_title, v_message, v_type, v_priority::smallint, v_active, v_starts_at, v_ends_at,
      v_show_ticker, v_show_center, v_pages, v_target_type, v_classes,
      v_students, v_max_impressions, v_duration::smallint,
      v_repeat, v_allow_dismiss, v_require_ack,
      v_link, v_link_label, public.current_student_id()
    )
    returning id into v_id;
  end if;

  return jsonb_build_object('success', true, 'id', v_id);
end;
$function$;

create or replace function public.admin_set_announcement_active(p_announcement_id uuid, p_is_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated uuid;
begin
  if not public.has_admin_permission('announcements') then
    raise insufficient_privilege using message = 'Announcement management permission required';
  end if;
  update public.announcements
  set is_active = coalesce(p_is_active, false), updated_at = now()
  where id = p_announcement_id
  returning id into v_updated;
  if v_updated is null then
    raise no_data_found using message = 'Announcement not found';
  end if;
  return jsonb_build_object('success', true);
end;
$function$;

create or replace function public.admin_delete_announcement(p_announcement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_deleted uuid;
begin
  if not public.has_admin_permission('announcements') then
    raise insufficient_privilege using message = 'Announcement management permission required';
  end if;
  delete from public.announcements where id = p_announcement_id returning id into v_deleted;
  if v_deleted is null then
    raise no_data_found using message = 'Announcement not found';
  end if;
  return jsonb_build_object('success', true);
end;
$function$;

create or replace function public.student_list_announcements(p_page text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_student_id bigint;
  v_class text;
  v_result jsonb;
  v_page text := coalesce(nullif(btrim(p_page), ''), 'dashboard.html');
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  v_student_id := public.current_student_id();
  if v_student_id is null then return '[]'::jsonb; end if;
  select class_group into v_class
  from public.students
  where id = v_student_id and lower(coalesce(role, 'student')) <> 'admin'
    and activated is true and archived_at is null;
  if not found then return '[]'::jsonb; end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.priority desc, x.created_at desc), '[]'::jsonb)
    into v_result
  from (
    select
      a.id, a.title, a.message, a.announcement_type, a.priority,
      a.starts_at, a.ends_at, a.show_in_ticker, a.show_in_center,
      a.display_pages, a.max_impressions, a.display_duration_seconds,
      a.repeat_interval_minutes, a.allow_dismiss, a.require_acknowledgement,
      a.link_url, a.link_label, a.created_at,
      coalesce(s.impression_count, 0) as impression_count,
      s.first_impression_at, s.last_impression_at, s.click_count,
      s.acknowledged_at, s.dismissed_at,
      (
        a.is_active is true
        and a.starts_at <= now()
        and (a.ends_at is null or a.ends_at > now())
        and a.show_in_ticker is true
        and (a.display_pages @> array['*']::text[] or a.display_pages @> array[v_page]::text[])
        and (a.target_type = 'all'
          or (a.target_type = 'classes' and v_class = any(a.target_classes))
          or (a.target_type = 'students' and v_student_id = any(a.target_student_ids)))
        and (s.dismissed_at is null)
        and (a.max_impressions = 0 or coalesce(s.impression_count, 0) < a.max_impressions)
        and (a.repeat_interval_minutes = 0 or s.last_impression_at is null
          or s.last_impression_at + make_interval(mins => a.repeat_interval_minutes) <= now())
      ) as can_show_in_ticker
    from public.announcements a
    left join public.announcement_student_state s
      on s.announcement_id = a.id and s.student_id = v_student_id
    where
      (
        (a.show_in_center is true
          and (a.display_pages @> array['*']::text[] or a.display_pages @> array[v_page]::text[])
          and (
            s.student_id is not null
            or (a.is_active is true and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now()))
          ))
        or
        (a.show_in_ticker is true and a.is_active is true
          and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
          and (a.display_pages @> array['*']::text[] or a.display_pages @> array[v_page]::text[])
          and (a.max_impressions = 0 or coalesce(s.impression_count, 0) < a.max_impressions)
          and (s.dismissed_at is null)
          and (a.repeat_interval_minutes = 0 or s.last_impression_at is null
            or s.last_impression_at + make_interval(mins => a.repeat_interval_minutes) <= now()))
      )
      and (a.target_type = 'all'
        or (a.target_type = 'classes' and v_class = any(a.target_classes))
        or (a.target_type = 'students' and v_student_id = any(a.target_student_ids)))
    order by a.priority desc, a.created_at desc
    limit 100
  ) x;

  return v_result;
end;
$function$;

create or replace function public.student_record_announcement_impression(
  p_announcement_id uuid,
  p_page text,
  p_display_token uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id bigint;
  v_class text;
  v_announcement public.announcements%rowtype;
  v_state public.announcement_student_state%rowtype;
  v_event_id uuid;
begin
  if auth.uid() is null then
    raise insufficient_privilege using message = 'Authentication required';
  end if;
  if p_display_token is null or p_page not in (
    'dashboard.html','courses.html','videos.html','practice.html','online-exams.html',
    'results.html','files.html','booking.html','physics-surprise.html'
  ) then
    raise invalid_parameter_value using message = 'Invalid display context';
  end if;

  v_student_id := public.current_student_id();
  select class_group into v_class
  from public.students
  where id = v_student_id and lower(coalesce(role, 'student')) <> 'admin'
    and activated is true and archived_at is null;
  if not found then
    raise insufficient_privilege using message = 'Active student account required';
  end if;

  select * into v_announcement
  from public.announcements a
  where a.id = p_announcement_id
    and a.is_active is true
    and a.starts_at <= now()
    and (a.ends_at is null or a.ends_at > now())
    and a.show_in_ticker is true
    and (a.display_pages @> array['*']::text[] or a.display_pages @> array[p_page]::text[])
    and (a.target_type = 'all'
      or (a.target_type = 'classes' and v_class = any(a.target_classes))
      or (a.target_type = 'students' and v_student_id = any(a.target_student_ids)));
  if not found then
    return jsonb_build_object('recorded', false, 'reason', 'not_eligible');
  end if;

  insert into public.announcement_student_state (announcement_id, student_id)
  values (p_announcement_id, v_student_id)
  on conflict (announcement_id, student_id) do nothing;

  select * into v_state
  from public.announcement_student_state
  where announcement_id = p_announcement_id and student_id = v_student_id
  for update;

  if v_state.dismissed_at is not null
     or (v_announcement.max_impressions > 0 and v_state.impression_count >= v_announcement.max_impressions)
     or (v_announcement.repeat_interval_minutes > 0
       and v_state.last_impression_at is not null
       and v_state.last_impression_at + make_interval(mins => v_announcement.repeat_interval_minutes) > now()) then
    return jsonb_build_object('recorded', false, 'reason', 'limit_reached');
  end if;

  insert into public.announcement_impressions (
    announcement_id, student_id, display_token, page_key
  ) values (
    p_announcement_id, v_student_id, p_display_token, p_page
  )
  on conflict (announcement_id, student_id, display_token) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return jsonb_build_object('recorded', false, 'reason', 'duplicate');
  end if;

  update public.announcement_student_state
  set impression_count = impression_count + 1,
      first_impression_at = coalesce(first_impression_at, now()),
      last_impression_at = now(),
      updated_at = now()
  where announcement_id = p_announcement_id and student_id = v_student_id
  returning * into v_state;

  return jsonb_build_object('recorded', true, 'impression_count', v_state.impression_count);
end;
$function$;

create or replace function public.student_acknowledge_announcement(p_announcement_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student_id bigint;
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  v_student_id := public.current_student_id();
  update public.announcement_student_state s
  set acknowledged_at = coalesce(s.acknowledged_at, now()), updated_at = now()
  where s.announcement_id = p_announcement_id and s.student_id = v_student_id
    and s.impression_count > 0
    and exists (
      select 1 from public.announcements a
      where a.id = p_announcement_id and a.require_acknowledgement is true
    );
  if not found then return jsonb_build_object('success', false, 'reason', 'not_available'); end if;
  return jsonb_build_object('success', true);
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
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  v_student_id := public.current_student_id();
  update public.announcement_student_state s
  set dismissed_at = coalesce(s.dismissed_at, now()), updated_at = now()
  where s.announcement_id = p_announcement_id and s.student_id = v_student_id
    and s.impression_count > 0
    and exists (
      select 1 from public.announcements a
      where a.id = p_announcement_id and a.allow_dismiss is true
    );
  if not found then return jsonb_build_object('success', false, 'reason', 'not_available'); end if;
  return jsonb_build_object('success', true);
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
begin
  if auth.uid() is null then raise insufficient_privilege using message = 'Authentication required'; end if;
  v_student_id := public.current_student_id();
  update public.announcement_student_state s
  set click_count = click_count + 1, last_clicked_at = now(), updated_at = now()
  where s.announcement_id = p_announcement_id and s.student_id = v_student_id
    and s.impression_count > 0
    and exists (
      select 1 from public.announcements a
      where a.id = p_announcement_id and a.link_url is not null and btrim(a.link_url) <> ''
    );
  return jsonb_build_object('success', found);
end;
$function$;

revoke all on function public.admin_list_announcements() from public, anon;
revoke all on function public.admin_list_announcement_students(text) from public, anon;
revoke all on function public.admin_save_announcement(jsonb) from public, anon;
revoke all on function public.admin_set_announcement_active(uuid, boolean) from public, anon;
revoke all on function public.admin_delete_announcement(uuid) from public, anon;
revoke all on function public.student_list_announcements(text) from public, anon;
revoke all on function public.student_record_announcement_impression(uuid, text, uuid) from public, anon;
revoke all on function public.student_acknowledge_announcement(uuid) from public, anon;
revoke all on function public.student_dismiss_announcement(uuid) from public, anon;
revoke all on function public.student_track_announcement_click(uuid) from public, anon;

grant execute on function public.admin_list_announcements() to authenticated;
grant execute on function public.admin_list_announcement_students(text) to authenticated;
grant execute on function public.admin_save_announcement(jsonb) to authenticated;
grant execute on function public.admin_set_announcement_active(uuid, boolean) to authenticated;
grant execute on function public.admin_delete_announcement(uuid) to authenticated;
grant execute on function public.student_list_announcements(text) to authenticated;
grant execute on function public.student_record_announcement_impression(uuid, text, uuid) to authenticated;
grant execute on function public.student_acknowledge_announcement(uuid) to authenticated;
grant execute on function public.student_dismiss_announcement(uuid) to authenticated;
grant execute on function public.student_track_announcement_click(uuid) to authenticated;


-- Extend the existing owner-controlled admin permission allow-list.
create or replace function public.owner_set_admin_permissions(p_admin_student_id bigint, p_permissions jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_target public.students%rowtype;
  v_clean jsonb;
  v_key text;
begin
  if not public.is_platform_owner() then
    raise insufficient_privilege using message = 'Owner access required';
  end if;
  if p_admin_student_id is null or p_admin_student_id = 7 then
    return jsonb_build_object('success', false, 'reason', 'owner_protected');
  end if;
  if p_permissions is null or jsonb_typeof(p_permissions) is distinct from 'object' then
    return jsonb_build_object('success', false, 'reason', 'invalid_permissions');
  end if;
  for v_key in select jsonb_object_keys(p_permissions) loop
    if v_key not in ('students','assignments','analytics','videos','files','exams','results','password_recovery','announcements')
       or jsonb_typeof(p_permissions -> v_key) is distinct from 'boolean' then
      return jsonb_build_object('success', false, 'reason', 'invalid_permissions');
    end if;
  end loop;
  v_clean := jsonb_build_object(
    'students', coalesce((p_permissions ->> 'students')::boolean, false),
    'assignments', coalesce((p_permissions ->> 'assignments')::boolean, false),
    'analytics', coalesce((p_permissions ->> 'analytics')::boolean, false),
    'videos', coalesce((p_permissions ->> 'videos')::boolean, false),
    'files', coalesce((p_permissions ->> 'files')::boolean, false),
    'exams', coalesce((p_permissions ->> 'exams')::boolean, false),
    'results', coalesce((p_permissions ->> 'results')::boolean, false),
    'password_recovery', coalesce((p_permissions ->> 'password_recovery')::boolean, false),
    'announcements', coalesce((p_permissions ->> 'announcements')::boolean, false)
  );
  select * into v_target from public.students where id = p_admin_student_id for update;
  if not found or lower(coalesce(v_target.role, '')) <> 'admin' then
    return jsonb_build_object('success', false, 'reason', 'admin_not_found');
  end if;
  if v_target.phone = '01027065087' or v_target.id = 7 then
    return jsonb_build_object('success', false, 'reason', 'owner_protected');
  end if;
  update public.students set admin_permissions = v_clean where id = p_admin_student_id;
  return jsonb_build_object('success', true, 'admin_student_id', p_admin_student_id, 'permissions', v_clean);
end;
$function$;
