alter table members add column if not exists curator_kind text;
alter table members add column if not exists excluded_at timestamptz;

update members
set curator_kind = 'both'
where role = 'curator' and curator_kind is null;

alter table tasks alter column assignee_b drop not null;
alter table tasks add column if not exists task_kind text not null default 'pair';

create table if not exists reports (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  week_key text not null,
  body text not null,
  submitted_at timestamptz not null default now(),
  unique (group_id, user_id, week_key)
);

create table if not exists rating_events (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  week_key text,
  kind text not null,
  points integer not null default 0,
  fine_kzt integer not null default 0,
  note text,
  counts_toward_exclusion boolean not null default false,
  ref text,
  created_by text,
  created_at timestamptz not null default now(),
  voided_at timestamptz
);

create unique index if not exists rating_events_ref_idx
  on rating_events (group_id, ref)
  where ref is not null and voided_at is null;

create table if not exists fines (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  rating_event_id integer,
  amount_kzt integer not null,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid')),
  paid_at timestamptz,
  marked_by text,
  created_at timestamptz not null default now()
);

create table if not exists exclusions (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  reason text not null,
  week_key text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  confirmed_by text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create table if not exists hot_seat_slots (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  starts_at timestamptz not null,
  problem text,
  tried text,
  desired text,
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'missed')),
  created_by text,
  created_at timestamptz not null default now()
);

create table if not exists draws (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  winner_user_id text not null,
  candidates text not null,
  drawn_by text,
  drawn_at timestamptz not null default now()
);

create table if not exists bot_starts (
  telegram_id text primary key,
  started_at timestamptz not null default now()
);
