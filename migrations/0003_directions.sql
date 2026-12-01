create table if not exists directions (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  kind text not null check (kind in ('money_business', 'money_career', 'health', 'family', 'growth', 'other')),
  label text not null,
  created_at timestamptz not null default now(),
  unique (group_id, user_id, kind)
);

create index if not exists directions_group_idx on directions (group_id);

alter table goals add column if not exists direction_id integer references directions (id) on delete set null;
