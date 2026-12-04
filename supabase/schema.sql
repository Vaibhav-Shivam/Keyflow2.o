-- KEYFLOW — Typing Coach with Error Analytics
-- Complete Supabase PostgreSQL Schema, Indexes, RLS Policies & Auth Triggers

create extension if not exists "pgcrypto";

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  username text unique not null check (username ~ '^[a-zA-Z0-9_]{3,20}$'),
  avatar_url text default 'cyan-diamond',
  xp integer not null default 0,
  level integer not null default 1,
  best_wpm numeric(6,2) not null default 0,
  best_accuracy numeric(5,2) not null default 0,
  privacy_settings jsonb not null default '{"public_profile": true, "allow_friend_requests": true, "show_on_leaderboard": true}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_username on public.profiles(lower(username));
create index if not exists idx_profiles_best_wpm on public.profiles(best_wpm desc);

-- 2. TYPING ATTEMPTS
create table if not exists public.typing_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null, -- timed, custom, lesson, weak_key, word_rain, space_typist, word_puzzle, zen, race
  difficulty text not null default 'intermediate',
  duration_sec integer not null default 30,
  gross_wpm numeric(6,2) not null default 0,
  net_wpm numeric(6,2) not null default 0,
  accuracy numeric(5,2) not null default 0,
  consistency numeric(5,2) not null default 0,
  longest_streak integer not null default 0,
  correct_chars integer not null default 0,
  incorrect_chars integer not null default 0,
  total_errors integer not null default 0,
  key_errors jsonb not null default '{}'::jsonb,
  confused_pairs jsonb not null default '{}'::jsonb,
  weak_bigrams jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_attempts_user_created on public.typing_attempts(user_id, created_at desc);
create index if not exists idx_attempts_created_wpm on public.typing_attempts(created_at desc, net_wpm desc);

-- 3. USER KEY STATS (Aggregated per-key error diagnostics)
create table if not exists public.user_key_stats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  key_char text not null,
  total_hits integer not null default 0,
  total_misses integer not null default 0,
  error_rate numeric(6,4) not null default 0,
  confused_with jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique(user_id, key_char)
);

create index if not exists idx_key_stats_user_err on public.user_key_stats(user_id, error_rate desc);

-- 4. USER ACHIEVEMENTS
create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_key text not null,
  unlocked_at timestamptz not null default now(),
  unique(user_id, badge_key)
);

-- 5. RACE HISTORY
create table if not exists public.race_history (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  race_type text not null check (race_type in ('global', 'private', 'bot')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  placement integer not null,
  wpm numeric(6,2) not null,
  accuracy numeric(5,2) not null,
  opponents jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_race_history_user on public.race_history(user_id, created_at desc);

-- 6. FRIENDSHIPS
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique(requester_id, addressee_id)
);

create index if not exists idx_friendships_users on public.friendships(requester_id, addressee_id, status);

-- 7. MESSAGES (1-to-1 Chat between accepted friends)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_pair on public.messages(sender_id, receiver_id, created_at desc);

-- 8. NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications(user_id, is_read, created_at desc);

-- 9. USER REPORTS
create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text default '',
  created_at timestamptz not null default now()
);

-- ROW LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.typing_attempts enable row level security;
alter table public.user_key_stats enable row level security;
alter table public.user_achievements enable row level security;
alter table public.race_history enable row level security;
alter table public.friendships enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.user_reports enable row level security;

create policy "Public profiles readable" on public.profiles
  for select using (
    auth.uid() = id or coalesce((privacy_settings->>'public_profile')::boolean, true) = true
  );
create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = id);

create policy "Own typing attempts" on public.typing_attempts
  for all using (auth.uid() = user_id);
create policy "Leaderboard readable attempts" on public.typing_attempts
  for select using (true);

create policy "Own key stats" on public.user_key_stats
  for all using (auth.uid() = user_id);

create policy "Achievements readable" on public.user_achievements
  for select using (true);
create policy "Own achievements insert" on public.user_achievements
  for insert with check (auth.uid() = user_id);

create policy "Own race history" on public.race_history
  for all using (auth.uid() = user_id);

create policy "Friendship participants" on public.friendships
  for all using (auth.uid() = requester_id or auth.uid() = addressee_id);

create policy "Message participants" on public.messages
  for select using (auth.uid() = sender_id or auth.uid() = receiver_id);
create policy "Send messages to accepted friends" on public.messages
  for insert with check (
    auth.uid() = sender_id and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and ((f.requester_id = sender_id and f.addressee_id = receiver_id)
          or (f.requester_id = receiver_id and f.addressee_id = sender_id))
    )
  );

create policy "Own notifications" on public.notifications
  for all using (auth.uid() = user_id);

create policy "Create user reports" on public.user_reports
  for insert with check (auth.uid() = reporter_id);

-- AUTH TRIGGER FOR AUTOMATIC PROFILE CREATION
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  base_username text;
begin
  base_username := coalesce(
    new.raw_user_meta_data->>'username',
    regexp_replace(split_part(new.email, '@', 1), '[^a-zA-Z0-9_]', '', 'g')
  );
  if length(base_username) < 3 then
    base_username := 'typist_' || substr(new.id::text, 1, 6);
  end if;
  insert into public.profiles (id, full_name, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', base_username),
    base_username
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
