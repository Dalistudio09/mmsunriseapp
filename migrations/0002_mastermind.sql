create table if not exists profiles (
  user_id text primary key,
  display_name text not null,
  friend_code text not null unique,
  active_group_id text,
  created_at timestamptz not null default now()
);

create table if not exists groups (
  id text primary key,
  name text not null,
  invite_code text not null unique,
  chat_url text,
  telegram_chat_id text,
  bot_token text,
  curator_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists members (
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  display_name text not null,
  role text not null check (role in ('curator', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create index if not exists members_user_idx on members (user_id);

create table if not exists goals (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  owner_id text,
  title text not null,
  deadline date,
  status text not null default 'open' check (status in ('open', 'done')),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  created_by text not null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create index if not exists goals_group_idx on goals (group_id);

create table if not exists tasks (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  title text not null,
  description text,
  assignee_a text not null,
  assignee_b text not null,
  status text not null default 'open' check (status in ('open', 'done')),
  created_by text not null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create index if not exists tasks_group_idx on tasks (group_id);

create table if not exists comments (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  target_type text not null check (target_type in ('goal', 'task')),
  target_id integer not null,
  user_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists comments_target_idx on comments (group_id, target_type, target_id);

create table if not exists reactions (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  target_type text not null check (target_type in ('goal', 'task')),
  target_id integer not null,
  user_id text not null,
  kind text not null check (kind in ('warm', 'bravo', 'spark', 'together')),
  created_at timestamptz not null default now(),
  unique (target_type, target_id, user_id, kind)
);

create table if not exists places (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  proposed_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists meetings (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  place_id integer,
  notes text,
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists meetings_group_idx on meetings (group_id, starts_at);

create table if not exists notifications (
  id serial primary key,
  user_id text not null,
  group_id text not null references groups (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  ref text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on notifications (user_id, group_id, read_at);

create table if not exists events (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  kind text not null,
  summary text not null,
  created_at timestamptz not null default now()
);

create index if not exists events_member_idx on events (group_id, user_id, created_at desc);

create table if not exists telegram_sent (
  group_id text not null references groups (id) on delete cascade,
  ref text not null,
  primary key (group_id, ref)
);
