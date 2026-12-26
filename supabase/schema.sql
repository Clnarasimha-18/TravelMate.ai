-- =============================================================================
-- TravelMate AI — Supabase Postgres Schema & RLS (Option A: Firebase Auth)
--
-- Designed for Firebase Auth + Supabase Postgres using Supabase Third-Party Auth.
-- Enable in Supabase Dashboard BEFORE testing authenticated writes:
--   Authentication -> Sign In / Providers -> Third-Party Auth -> Add Firebase
--   Firebase Project ID: spiritual-haiku-xtpdm
--
-- All user ID columns use TEXT (Firebase UIDs are alphanumeric strings, not UUIDs).
-- All 19 tables are created BEFORE any table-referencing helper functions.
-- Safe to re-run (idempotent).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pure JWT & Timestamp Helpers (no public table references)
-- -----------------------------------------------------------------------------

create or replace function public.firebase_uid()
returns text
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

create or replace function public.is_email_verified()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() ->> 'email_verified')::boolean, false);
$$;

create or replace function public.set_timestamps_on_insert()
returns trigger
language plpgsql
as $$
begin
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.set_updated_at_only()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tables (19 entities matching firebase-blueprint.json; TEXT Firebase UIDs)
-- -----------------------------------------------------------------------------

-- 2.1 Admins RBAC marker table
create table if not exists public.admins (
  uid text primary key check (uid ~ '^[a-zA-Z0-9_-]{1,128}$'),
  granted_by text not null check (char_length(granted_by) between 1 and 128),
  created_at timestamptz not null default now()
);

-- 2.2 Non-PII User Profiles
create table if not exists public.user_profiles (
  owner_id text primary key check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  home_city text not null default '' check (char_length(home_city) <= 80),
  preferred_style text not null default 'Balanced'
    check (preferred_style in ('Balanced', 'Cultural', 'Nature', 'Relaxed')),
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.3 Isolated PII (email & avatar) — strictly owner or admin
create table if not exists public.user_private_info (
  owner_id text primary key check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  email text not null check (char_length(email) between 3 and 200),
  photo_url text not null default '' check (char_length(photo_url) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.4 User Personalization Preferences
create table if not exists public.user_preferences (
  owner_id text primary key check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  preferred_categories jsonb not null default '[]'::jsonb
    check (jsonb_typeof(preferred_categories) = 'array' and jsonb_array_length(preferred_categories) <= 10),
  interests jsonb not null default '[]'::jsonb
    check (jsonb_typeof(interests) = 'array' and jsonb_array_length(interests) <= 12),
  budget_level text not null default 'Moderate'
    check (budget_level in ('Budget', 'Moderate', 'Comfort', 'Luxury')),
  preferred_duration_days integer not null default 3 check (preferred_duration_days between 1 and 30),
  preferred_region text not null default '' check (char_length(preferred_region) <= 60),
  travel_style text not null default 'Balanced'
    check (travel_style in ('Solo', 'Couple', 'Family', 'Friends', 'Student', 'Balanced')),
  personalization_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 2.5 Favourites
create table if not exists public.favourites (
  owner_id text not null check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  destination_id text not null check (destination_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  created_at timestamptz not null default now(),
  primary key (owner_id, destination_id)
);

-- 2.6 Saved Multi-Stop Journeys
create table if not exists public.journeys (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  owner_id text not null check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  title text not null check (char_length(title) between 1 and 140),
  start_date text not null default '' check (char_length(start_date) <= 32),
  days_count integer not null default 1 check (days_count between 1 and 60),
  travellers integer not null default 1 check (travellers between 1 and 50),
  travel_mode text not null default 'CAR'
    check (travel_mode in ('CAR', 'BIKE', 'BUS', 'TRAIN', 'WALKING')),
  total_budget_inr numeric not null default 0 check (total_budget_inr >= 0),
  status text not null default 'Draft' check (status in ('Draft', 'Planned', 'Completed')),
  notes text not null default '' check (char_length(notes) <= 2000),
  start_location jsonb not null default '{}'::jsonb,
  end_location jsonb not null default '{}'::jsonb,
  intermediate_stops jsonb not null default '[]'::jsonb
    check (jsonb_typeof(intermediate_stops) = 'array' and jsonb_array_length(intermediate_stops) <= 20),
  interests jsonb not null default '[]'::jsonb
    check (jsonb_typeof(interests) = 'array' and jsonb_array_length(interests) <= 10),
  total_distance_km double precision,
  total_duration_minutes double precision,
  route_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_journeys_owner_id on public.journeys(owner_id);

-- 2.7 Budget Plans
create table if not exists public.budgets (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  owner_id text not null check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  title text not null check (char_length(title) between 1 and 140),
  starting_location text not null default '' check (char_length(starting_location) <= 120),
  destination_names jsonb not null default '[]'::jsonb
    check (jsonb_typeof(destination_names) = 'array' and jsonb_array_length(destination_names) <= 15),
  travellers integer not null default 1 check (travellers between 1 and 50),
  days_count integer not null default 1 check (days_count between 1 and 60),
  currency text not null default 'INR' check (char_length(currency) between 3 and 6),
  accommodation numeric not null default 0 check (accommodation >= 0),
  food numeric not null default 0 check (food >= 0),
  transportation numeric not null default 0 check (transportation >= 0),
  activities numeric not null default 0 check (activities >= 0),
  other numeric not null default 0 check (other >= 0),
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_budgets_owner_id on public.budgets(owner_id);

-- 2.8 Community Destination Suggestions (authenticated)
create table if not exists public.suggestions (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  author_id text not null check (author_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  name text not null check (char_length(name) between 2 and 120),
  state text not null check (char_length(state) between 2 and 80),
  district text not null default '' check (char_length(district) <= 80),
  city text not null check (char_length(city) between 2 and 80),
  category text not null check (char_length(category) between 2 and 50),
  description text not null check (char_length(description) between 10 and 1200),
  source_note text not null default '' check (char_length(source_note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_suggestions_author_id on public.suggestions(author_id);

-- 2.9 Admin-Managed Destinations Catalog
create table if not exists public.destinations (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  name text not null check (char_length(name) between 2 and 120),
  country text not null default 'India' check (char_length(country) between 2 and 80),
  state text not null check (char_length(state) between 2 and 80),
  district text not null default '' check (char_length(district) <= 80),
  city text not null check (char_length(city) between 2 and 80),
  region text not null default '' check (char_length(region) <= 60),
  category text not null check (char_length(category) between 2 and 50),
  type text not null default '' check (char_length(type) <= 40),
  short_description text not null check (char_length(short_description) between 1 and 300),
  description text not null default '' check (char_length(description) <= 3000),
  latitude double precision not null default 0 check (latitude between -90 and 90),
  longitude double precision not null default 0 check (longitude between -180 and 180),
  place_id text not null default '' check (char_length(place_id) <= 200),
  best_season text not null default '' check (char_length(best_season) <= 120),
  ideal_duration text not null default '' check (char_length(ideal_duration) <= 80),
  opening_note text not null default '' check (char_length(opening_note) <= 400),
  entry_fee_note text not null default '' check (char_length(entry_fee_note) <= 400),
  official_source_label text not null default '' check (char_length(official_source_label) <= 160),
  image_url text not null default '' check (char_length(image_url) <= 500),
  gallery_urls jsonb not null default '[]'::jsonb
    check (jsonb_typeof(gallery_urls) = 'array' and jsonb_array_length(gallery_urls) <= 12),
  travel_tips jsonb not null default '[]'::jsonb
    check (jsonb_typeof(travel_tips) = 'array' and jsonb_array_length(travel_tips) <= 12),
  is_featured boolean not null default false,
  status text not null default 'published' check (status in ('published', 'draft')),
  translations jsonb not null default '{}'::jsonb,
  created_by text not null default '' check (char_length(created_by) <= 128),
  updated_by text not null check (char_length(updated_by) between 1 and 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_destinations_status on public.destinations(status);

-- 2.10 Key Attractions linked to Parent Destinations
create table if not exists public.attractions (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  parent_destination_id text not null check (parent_destination_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  name text not null check (char_length(name) between 2 and 140),
  category text not null check (char_length(category) between 2 and 50),
  short_description text not null check (char_length(short_description) between 1 and 300),
  description text not null default '' check (char_length(description) <= 3000),
  country text not null default 'India' check (char_length(country) between 2 and 80),
  state text not null check (char_length(state) between 2 and 80),
  district text not null default '' check (char_length(district) <= 80),
  city text not null check (char_length(city) between 1 and 80),
  location_name text not null check (char_length(location_name) between 1 and 200),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  place_id text not null default '' check (char_length(place_id) <= 200),
  image_url text not null default '' check (char_length(image_url) <= 500),
  gallery_urls jsonb not null default '[]'::jsonb
    check (jsonb_typeof(gallery_urls) = 'array' and jsonb_array_length(gallery_urls) <= 12),
  best_visiting_time text not null default '' check (char_length(best_visiting_time) <= 120),
  entry_fee_note text not null default '' check (char_length(entry_fee_note) <= 300),
  visiting_note text not null default '' check (char_length(visiting_note) <= 500),
  display_order integer not null default 0,
  status text not null default 'published' check (status in ('published', 'draft')),
  translations jsonb not null default '{}'::jsonb,
  created_by text not null default '' check (char_length(created_by) <= 128),
  updated_by text not null check (char_length(updated_by) between 1 and 128),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_attractions_parent on public.attractions(parent_destination_id, status);

-- 2.11 Admin-only Image Backup & Attribution Records
create table if not exists public.image_backups (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  entity_type text not null check (entity_type in ('destination', 'attraction')),
  entity_id text not null check (entity_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  entity_name text not null check (char_length(entity_name) between 1 and 140),
  original_url text not null default '' check (char_length(original_url) <= 500),
  backup_url text not null default '' check (char_length(backup_url) <= 500),
  attribution text not null default '' check (char_length(attribution) <= 200),
  license text not null default '' check (char_length(license) <= 120),
  backup_status text not null default 'pending'
    check (backup_status in ('backed_up', 'pending', 'external', 'missing', 'broken')),
  notes text not null default '' check (char_length(notes) <= 400),
  updated_by text not null check (char_length(updated_by) between 1 and 128),
  updated_at timestamptz not null default now()
);

-- 2.12 Collaborative Group Trips
create table if not exists public.trips (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  organizer_id text not null check (organizer_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  title text not null check (char_length(title) between 2 and 140),
  starting_location text not null default '' check (char_length(starting_location) <= 120),
  start_date text not null default '' check (char_length(start_date) <= 32),
  end_date text not null default '' check (char_length(end_date) <= 32),
  status text not null default 'Planning' check (status in ('Planning', 'Upcoming', 'Completed')),
  currency text not null default 'INR' check (char_length(currency) between 3 and 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_trips_organizer on public.trips(organizer_id);

-- 2.13 Group Trip Members
create table if not exists public.trip_members (
  trip_id text not null references public.trips(id) on delete cascade,
  user_id text not null check (user_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  role text not null check (role in ('organizer', 'participant')),
  invite_code text not null default '' check (char_length(invite_code) <= 32),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

-- 2.14 Trip Invites
create table if not exists public.trip_invites (
  code text primary key check (code ~ '^[a-zA-Z0-9_-]{6,32}$'),
  trip_id text not null references public.trips(id) on delete cascade,
  trip_title text not null check (char_length(trip_title) between 2 and 140),
  organizer_id text not null check (organizer_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2.15 Owner-scoped Joined Trip Pointers
create table if not exists public.joined_trips (
  owner_id text not null check (owner_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  trip_id text not null references public.trips(id) on delete cascade,
  trip_title text not null check (char_length(trip_title) between 2 and 140),
  role text not null check (role in ('organizer', 'participant')),
  joined_at timestamptz not null default now(),
  primary key (owner_id, trip_id)
);

-- 2.16 Shared Group Expenses
create table if not exists public.trip_expenses (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  trip_id text not null references public.trips(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 140),
  amount numeric not null check (amount >= 0),
  currency text not null default 'INR' check (char_length(currency) between 3 and 6),
  category text not null check (
    category in ('Accommodation', 'Food', 'Transportation', 'Tickets', 'Shopping', 'Activities', 'Other')
  ),
  expense_date text not null default '' check (char_length(expense_date) <= 32),
  paid_by_user_id text not null check (paid_by_user_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  created_by text not null check (created_by ~ '^[a-zA-Z0-9_-]{1,128}$'),
  split_mode text not null check (split_mode in ('equal', 'custom', 'percentage')),
  participant_ids jsonb not null default '[]'::jsonb
    check (jsonb_typeof(participant_ids) = 'array' and jsonb_array_length(participant_ids) <= 50),
  custom_shares jsonb not null default '{}'::jsonb,
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_trip_expenses_trip_id on public.trip_expenses(trip_id);

-- 2.17 Friend Decision Polls
create table if not exists public.polls (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  creator_id text not null check (creator_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  creator_name text not null check (char_length(creator_name) between 1 and 80),
  title text not null check (char_length(title) between 2 and 140),
  question text not null default '' check (char_length(question) <= 400),
  category text not null default 'general'
    check (category in ('destination', 'dates', 'budget', 'activity', 'general')),
  options jsonb not null
    check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 8),
  allow_multiple boolean not null default false,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_polls_creator on public.polls(creator_id);

-- 2.18 Poll Votes
create table if not exists public.poll_votes (
  poll_id text not null references public.polls(id) on delete cascade,
  voter_id text not null check (voter_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  voter_name text not null check (char_length(voter_name) between 1 and 80),
  selected_option_ids jsonb not null
    check (jsonb_typeof(selected_option_ids) = 'array' and jsonb_array_length(selected_option_ids) between 1 and 8),
  voted_at timestamptz not null default now(),
  primary key (poll_id, voter_id)
);

-- 2.19 Public Missing-Place Suggestions (pending-only public insert; admin-only read/review)
create table if not exists public.place_suggestions (
  suggestion_id text primary key check (suggestion_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  place_name text not null check (char_length(place_name) between 2 and 140),
  category text not null check (char_length(category) between 2 and 50),
  description text not null default '' check (char_length(description) <= 1200),
  why_add text not null default '' check (char_length(why_add) <= 600),
  country text not null default 'India' check (char_length(country) between 2 and 80),
  state text not null check (char_length(state) between 2 and 80),
  district text not null default '' check (char_length(district) <= 80),
  city text not null check (char_length(city) between 2 and 80),
  location_name text not null check (char_length(location_name) between 2 and 200),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  map_link text not null default '' check (char_length(map_link) <= 500),
  submitted_image_reference text not null default '' check (char_length(submitted_image_reference) <= 500),
  optional_contact_email text not null default '' check (char_length(optional_contact_email) <= 200),
  suggested_attractions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(suggested_attractions) = 'array' and jsonb_array_length(suggested_attractions) <= 10),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'duplicate')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text check (reviewed_by is null or reviewed_by ~ '^[a-zA-Z0-9_-]{1,128}$'),
  admin_notes text not null default '' check (char_length(admin_notes) <= 800),
  published_destination_id text check (published_destination_id is null or char_length(published_destination_id) <= 128)
);

-- -----------------------------------------------------------------------------
-- 3. Admin, Role Guard, Membership Helper & Invite Join RPC (SECURITY DEFINER)
-- -----------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.firebase_uid() is not null
    and public.is_email_verified()
    and (
      coalesce((auth.jwt() ->> 'admin')::boolean, false)
      or exists (select 1 from public.admins a where a.uid = public.firebase_uid())
      or lower(coalesce(auth.jwt() ->> 'email', '')) = 'clnarasimha08@gmail.com'
    );
$$;

create or replace function public.guard_user_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.role <> 'user' and not public.is_admin() then
      raise exception 'Cannot self-assign admin role';
    end if;
    new.created_at := now();
    new.updated_at := now();
  elsif tg_op = 'UPDATE' then
    if new.owner_id <> old.owner_id then
      raise exception 'owner_id is immutable';
    end if;
    if new.role <> old.role and not public.is_admin() then
      raise exception 'role cannot be modified by non-admins';
    end if;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.is_trip_member(p_trip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.firebase_uid() is not null and (
    exists (
      select 1 from public.trips t
      where t.id = p_trip_id and t.organizer_id = public.firebase_uid()
    )
    or exists (
      select 1 from public.trip_members m
      where m.trip_id = p_trip_id and m.user_id = public.firebase_uid()
    )
  );
$$;

create or replace function public.join_trip_by_code(p_code text, p_display_name text)
returns public.trip_invites
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.trip_invites;
  v_uid text := public.firebase_uid();
  v_name text := left(btrim(coalesce(p_display_name, '')), 80);
begin
  if v_uid is null or not public.is_email_verified() then
    raise exception 'Verified authentication required to join a trip';
  end if;
  if char_length(v_name) = 0 then
    v_name := 'Traveller';
  end if;

  select * into v_invite
  from public.trip_invites
  where code = p_code and active = true;

  if not found then
    raise exception 'Invite code is invalid or inactive';
  end if;

  insert into public.trip_members (trip_id, user_id, display_name, role, invite_code, joined_at)
  values (v_invite.trip_id, v_uid, v_name, 'participant', v_invite.code, now())
  on conflict (trip_id, user_id) do nothing;

  insert into public.joined_trips (owner_id, trip_id, trip_title, role, joined_at)
  values (v_uid, v_invite.trip_id, v_invite.trip_title, 'participant', now())
  on conflict (owner_id, trip_id) do nothing;

  return v_invite;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Server-controlled Timestamp & Role Guards
-- -----------------------------------------------------------------------------

drop trigger if exists trg_user_profiles_guard on public.user_profiles;
create trigger trg_user_profiles_guard
  before insert or update on public.user_profiles
  for each row execute function public.guard_user_profile_role();

drop trigger if exists trg_user_private_ins on public.user_private_info;
create trigger trg_user_private_ins before insert on public.user_private_info
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_user_private_upd on public.user_private_info;
create trigger trg_user_private_upd before update on public.user_private_info
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_prefs_upd on public.user_preferences;
create trigger trg_user_prefs_upd before insert or update on public.user_preferences
  for each row execute function public.set_updated_at_only();

drop trigger if exists trg_journeys_ins on public.journeys;
create trigger trg_journeys_ins before insert on public.journeys
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_journeys_upd on public.journeys;
create trigger trg_journeys_upd before update on public.journeys
  for each row execute function public.set_updated_at();

drop trigger if exists trg_budgets_ins on public.budgets;
create trigger trg_budgets_ins before insert on public.budgets
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_budgets_upd on public.budgets;
create trigger trg_budgets_upd before update on public.budgets
  for each row execute function public.set_updated_at();

drop trigger if exists trg_suggestions_ins on public.suggestions;
create trigger trg_suggestions_ins before insert on public.suggestions
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_suggestions_upd on public.suggestions;
create trigger trg_suggestions_upd before update on public.suggestions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_destinations_ins on public.destinations;
create trigger trg_destinations_ins before insert on public.destinations
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_destinations_upd on public.destinations;
create trigger trg_destinations_upd before update on public.destinations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_attractions_ins on public.attractions;
create trigger trg_attractions_ins before insert on public.attractions
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_attractions_upd on public.attractions;
create trigger trg_attractions_upd before update on public.attractions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_image_backups_upd on public.image_backups;
create trigger trg_image_backups_upd before insert or update on public.image_backups
  for each row execute function public.set_updated_at_only();

drop trigger if exists trg_trips_ins on public.trips;
create trigger trg_trips_ins before insert on public.trips
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_trips_upd on public.trips;
create trigger trg_trips_upd before update on public.trips
  for each row execute function public.set_updated_at();

drop trigger if exists trg_trip_expenses_ins on public.trip_expenses;
create trigger trg_trip_expenses_ins before insert on public.trip_expenses
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_trip_expenses_upd on public.trip_expenses;
create trigger trg_trip_expenses_upd before update on public.trip_expenses
  for each row execute function public.set_updated_at();

drop trigger if exists trg_polls_ins on public.polls;
create trigger trg_polls_ins before insert on public.polls
  for each row execute function public.set_timestamps_on_insert();
drop trigger if exists trg_polls_upd on public.polls;
create trigger trg_polls_upd before update on public.polls
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Enable Row Level Security (Default Deny on all 19 tables)
-- -----------------------------------------------------------------------------

alter table public.admins enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_private_info enable row level security;
alter table public.user_preferences enable row level security;
alter table public.favourites enable row level security;
alter table public.journeys enable row level security;
alter table public.budgets enable row level security;
alter table public.suggestions enable row level security;
alter table public.destinations enable row level security;
alter table public.attractions enable row level security;
alter table public.image_backups enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invites enable row level security;
alter table public.joined_trips enable row level security;
alter table public.trip_expenses enable row level security;
alter table public.polls enable row level security;
alter table public.poll_votes enable row level security;
alter table public.place_suggestions enable row level security;

-- 5.1 admins
drop policy if exists admins_select on public.admins;
create policy admins_select on public.admins for select
  using (public.firebase_uid() = uid or public.is_admin());
drop policy if exists admins_manage on public.admins;
create policy admins_manage on public.admins for all
  using (public.is_admin()) with check (public.is_admin());

-- 5.2 user_profiles
drop policy if exists user_profiles_select on public.user_profiles;
create policy user_profiles_select on public.user_profiles for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists user_profiles_insert on public.user_profiles;
create policy user_profiles_insert on public.user_profiles for insert
  with check (
    (public.firebase_uid() = owner_id and public.is_email_verified() and role = 'user')
    or public.is_admin()
  );
drop policy if exists user_profiles_update on public.user_profiles;
create policy user_profiles_update on public.user_profiles for update
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists user_profiles_delete on public.user_profiles;
create policy user_profiles_delete on public.user_profiles for delete
  using (public.is_admin());

-- 5.3 user_private_info (PII isolated)
drop policy if exists user_private_select on public.user_private_info;
create policy user_private_select on public.user_private_info for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists user_private_write on public.user_private_info;
create policy user_private_write on public.user_private_info for all
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin());

-- 5.4 user_preferences
drop policy if exists user_prefs_select on public.user_preferences;
create policy user_prefs_select on public.user_preferences for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists user_prefs_write on public.user_preferences;
create policy user_prefs_write on public.user_preferences for all
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin());

-- 5.5 favourites
drop policy if exists favourites_select on public.favourites;
create policy favourites_select on public.favourites for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists favourites_write on public.favourites;
create policy favourites_write on public.favourites for all
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin());

-- 5.6 journeys
drop policy if exists journeys_select on public.journeys;
create policy journeys_select on public.journeys for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists journeys_write on public.journeys;
create policy journeys_write on public.journeys for all
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin());

-- 5.7 budgets
drop policy if exists budgets_select on public.budgets;
create policy budgets_select on public.budgets for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists budgets_write on public.budgets;
create policy budgets_write on public.budgets for all
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin());

-- 5.8 suggestions
drop policy if exists suggestions_select on public.suggestions;
create policy suggestions_select on public.suggestions for select
  using (public.firebase_uid() = author_id or public.is_admin());
drop policy if exists suggestions_insert on public.suggestions;
create policy suggestions_insert on public.suggestions for insert
  with check (
    public.firebase_uid() = author_id
    and public.is_email_verified()
    and status = 'pending'
  );
drop policy if exists suggestions_admin_update on public.suggestions;
create policy suggestions_admin_update on public.suggestions for update
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists suggestions_admin_delete on public.suggestions;
create policy suggestions_admin_delete on public.suggestions for delete
  using (public.is_admin() or public.firebase_uid() = author_id);

-- 5.9 destinations (public read for published; admin-only write)
drop policy if exists destinations_select on public.destinations;
create policy destinations_select on public.destinations for select
  using (status = 'published' or public.is_admin());
drop policy if exists destinations_admin_write on public.destinations;
create policy destinations_admin_write on public.destinations for all
  using (public.is_admin()) with check (public.is_admin());

-- 5.10 attractions (public read for published; admin-only write)
drop policy if exists attractions_select on public.attractions;
create policy attractions_select on public.attractions for select
  using (status = 'published' or public.is_admin());
drop policy if exists attractions_admin_write on public.attractions;
create policy attractions_admin_write on public.attractions for all
  using (public.is_admin()) with check (public.is_admin());

-- 5.11 image_backups (strictly admin-only)
drop policy if exists image_backups_admin on public.image_backups;
create policy image_backups_admin on public.image_backups for all
  using (public.is_admin()) with check (public.is_admin());

-- 5.12 trips
drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips for select
  using (public.is_trip_member(id) or public.is_admin());
drop policy if exists trips_insert on public.trips;
create policy trips_insert on public.trips for insert
  with check (public.firebase_uid() = organizer_id and public.is_email_verified());
drop policy if exists trips_update on public.trips;
create policy trips_update on public.trips for update
  using ((public.firebase_uid() = organizer_id and public.is_email_verified()) or public.is_admin())
  with check (public.firebase_uid() = organizer_id or public.is_admin());
drop policy if exists trips_delete on public.trips;
create policy trips_delete on public.trips for delete
  using (public.firebase_uid() = organizer_id or public.is_admin());

-- 5.13 trip_members
drop policy if exists trip_members_select on public.trip_members;
create policy trip_members_select on public.trip_members for select
  using (public.is_trip_member(trip_id) or public.is_admin());
drop policy if exists trip_members_insert on public.trip_members;
create policy trip_members_insert on public.trip_members for insert
  with check (
    public.is_admin()
    or (
      public.is_email_verified()
      and exists (
        select 1 from public.trips t
        where t.id = trip_id and t.organizer_id = public.firebase_uid()
      )
    )
  );
drop policy if exists trip_members_delete on public.trip_members;
create policy trip_members_delete on public.trip_members for delete
  using (
    public.is_admin()
    or user_id = public.firebase_uid()
    or exists (
      select 1 from public.trips t
      where t.id = trip_id and t.organizer_id = public.firebase_uid()
    )
  );

-- 5.14 trip_invites
drop policy if exists trip_invites_manage on public.trip_invites;
create policy trip_invites_manage on public.trip_invites for all
  using (public.firebase_uid() = organizer_id or public.is_admin())
  with check (public.firebase_uid() = organizer_id or public.is_admin());

-- 5.15 joined_trips
drop policy if exists joined_trips_select on public.joined_trips;
create policy joined_trips_select on public.joined_trips for select
  using (public.firebase_uid() = owner_id or public.is_admin());
drop policy if exists joined_trips_write on public.joined_trips;
create policy joined_trips_write on public.joined_trips for all
  using ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin())
  with check ((public.firebase_uid() = owner_id and public.is_email_verified()) or public.is_admin());

-- 5.16 trip_expenses
drop policy if exists trip_expenses_select on public.trip_expenses;
create policy trip_expenses_select on public.trip_expenses for select
  using (public.is_trip_member(trip_id) or public.is_admin());
drop policy if exists trip_expenses_insert on public.trip_expenses;
create policy trip_expenses_insert on public.trip_expenses for insert
  with check (
    public.is_email_verified()
    and created_by = public.firebase_uid()
    and public.is_trip_member(trip_id)
  );
drop policy if exists trip_expenses_update on public.trip_expenses;
create policy trip_expenses_update on public.trip_expenses for update
  using (
    public.is_admin()
    or (public.is_email_verified() and created_by = public.firebase_uid() and public.is_trip_member(trip_id))
  )
  with check (public.is_admin() or public.is_trip_member(trip_id));
drop policy if exists trip_expenses_delete on public.trip_expenses;
create policy trip_expenses_delete on public.trip_expenses for delete
  using (
    public.is_admin()
    or created_by = public.firebase_uid()
    or exists (
      select 1 from public.trips t
      where t.id = trip_id and t.organizer_id = public.firebase_uid()
    )
  );

-- 5.17 polls
drop policy if exists polls_select on public.polls;
create policy polls_select on public.polls for select
  using (true);
drop policy if exists polls_insert on public.polls;
create policy polls_insert on public.polls for insert
  with check (public.firebase_uid() = creator_id and public.is_email_verified());
drop policy if exists polls_update on public.polls;
create policy polls_update on public.polls for update
  using ((public.firebase_uid() = creator_id and public.is_email_verified()) or public.is_admin())
  with check (public.firebase_uid() = creator_id or public.is_admin());
drop policy if exists polls_delete on public.polls;
create policy polls_delete on public.polls for delete
  using (public.firebase_uid() = creator_id or public.is_admin());

-- 5.18 poll_votes
drop policy if exists poll_votes_select on public.poll_votes;
create policy poll_votes_select on public.poll_votes for select
  using (true);
drop policy if exists poll_votes_write on public.poll_votes;
create policy poll_votes_write on public.poll_votes for all
  using ((public.firebase_uid() = voter_id and public.is_email_verified()) or public.is_admin())
  with check (
    (
      public.firebase_uid() = voter_id
      and public.is_email_verified()
      and exists (select 1 from public.polls p where p.id = poll_id and p.status = 'open')
    )
    or public.is_admin()
  );

-- 5.19 place_suggestions (public pending-only insert; admin-only read/update/delete)
drop policy if exists place_suggestions_insert on public.place_suggestions;
create policy place_suggestions_insert on public.place_suggestions for insert
  with check (
    status = 'pending'
    and reviewed_at is null
    and reviewed_by is null
    and admin_notes = ''
  );
drop policy if exists place_suggestions_admin_select on public.place_suggestions;
create policy place_suggestions_admin_select on public.place_suggestions for select
  using (public.is_admin());
drop policy if exists place_suggestions_admin_update on public.place_suggestions;
create policy place_suggestions_admin_update on public.place_suggestions for update
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists place_suggestions_admin_delete on public.place_suggestions;
create policy place_suggestions_admin_delete on public.place_suggestions for delete
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 6. Grants, Realtime & Schema Reload
-- -----------------------------------------------------------------------------
-- NOTE: Firebase ID tokens do not include `"role": "authenticated"` by default,
-- so Supabase PostgREST executes verified Firebase requests under the `anon`
-- role with `auth.jwt()` populated. All 19 tables have strict RLS enabled
-- requiring `public.firebase_uid()`, `public.is_email_verified()`, or
-- `public.is_admin()`, so unauthenticated requests (firebase_uid IS NULL)
-- remain completely blocked by RLS.

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on function public.join_trip_by_code(text, text) to anon, authenticated;
grant execute on function public.firebase_uid() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_email_verified() to anon, authenticated;
grant execute on function public.is_trip_member(text) to anon, authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['place_suggestions', 'poll_votes', 'trip_members', 'trip_expenses']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    exception when duplicate_object then
      null;
    end;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
