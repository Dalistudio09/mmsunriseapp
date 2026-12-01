alter table profiles add column if not exists platform_role text not null default 'user';
alter table profiles add column if not exists blocked boolean not null default false;
