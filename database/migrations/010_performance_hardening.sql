-- Performance indexes and a shared, database-backed API rate limiter.
-- Apply this migration before deploying the application changes.

create extension if not exists pg_trgm;

create index if not exists idx_profiles_student_name_trgm
  on public.profiles using gin (full_name gin_trgm_ops)
  where role = 'student';

create index if not exists idx_enrollments_student_created
  on public.student_enrollments (student_id, created_at desc);

create index if not exists idx_approval_status_created
  on public.student_approval_requests (status, created_at desc);

create schema if not exists school_internal;
revoke all on schema school_internal from public, anon, authenticated;

create table if not exists school_internal.api_rate_limits (
  user_id uuid not null,
  action text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  primary key (user_id, action),
  constraint api_rate_limits_count_positive check (request_count >= 0)
);

revoke all on school_internal.api_rate_limits from public, anon, authenticated;
alter table school_internal.api_rate_limits enable row level security;

create or replace function public.consume_api_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_action is null or length(p_action) > 80 or p_action !~ '^[a-z0-9:_-]+$'
     or p_limit < 1 or p_limit > 1000
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit configuration' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  insert into school_internal.api_rate_limits as current_limit
    (user_id, action, window_start, request_count)
  values (v_user_id, p_action, v_window_start, 1)
  on conflict (user_id, action) do update
    set window_start = excluded.window_start,
        request_count = case
          when current_limit.window_start = excluded.window_start
            then current_limit.request_count + 1
          else 1
        end
  returning request_count into v_count;

  return jsonb_build_object(
    'allowed', v_count <= p_limit,
    'remaining', greatest(0, p_limit - v_count),
    'retry_after',
      greatest(1, ceil(extract(epoch from (v_window_start + make_interval(secs => p_window_seconds) - v_now)))::integer)
  );
end;
$$;

revoke all on function public.consume_api_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.consume_api_rate_limit(text, integer, integer) to authenticated;
