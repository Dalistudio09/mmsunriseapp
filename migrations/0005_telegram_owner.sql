alter table profiles add column if not exists telegram_id text;
create unique index if not exists profiles_telegram_idx on profiles (telegram_id);
