alter table groups add column if not exists reminders_on boolean not null default true;
alter table groups add column if not exists community_name text;
alter table groups add column if not exists logo_url text;

alter table profiles add column if not exists help_need text;
alter table profiles add column if not exists photo_url text;
alter table profiles add column if not exists onboarded boolean not null default false;
alter table profiles add column if not exists theme text not null default 'light';
alter table profiles add column if not exists accent text not null default 'pine';
alter table profiles add column if not exists paper text not null default 'cream';
alter table profiles add column if not exists text_size text not null default 'normal';

alter table meetings add column if not exists format text not null default 'offline';
alter table meetings add column if not exists join_url text;
alter table meetings add column if not exists repeat_rule text not null default 'once';
alter table meetings add column if not exists hot_seats text;
alter table meetings add column if not exists seat_minutes integer not null default 15;

create table if not exists commitments (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  meeting_id integer,
  week_key text not null,
  body text not null,
  status text not null default 'open' check (status in ('open', 'done', 'missed')),
  why text,
  goal_id integer,
  created_at timestamptz not null default now()
);

create index if not exists commitments_group_idx on commitments (group_id, week_key);

create table if not exists presence (
  meeting_id integer not null,
  user_id text not null,
  present boolean not null default true,
  primary key (meeting_id, user_id)
);

create table if not exists seat_notes (
  id serial primary key,
  meeting_id integer not null,
  user_id text not null,
  author_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists books (
  id text primary key,
  title text not null,
  author text not null,
  about text not null,
  category text not null
);

create table if not exists book_marks (
  user_id text not null,
  book_id text not null references books (id) on delete cascade,
  status text not null check (status in ('want', 'read')),
  primary key (user_id, book_id)
);

create table if not exists quotes (
  id serial primary key,
  body text not null,
  author text not null
);

create table if not exists wins (
  id serial primary key,
  group_id text not null references groups (id) on delete cascade,
  user_id text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists win_reactions (
  win_id integer not null references wins (id) on delete cascade,
  user_id text not null,
  primary key (win_id, user_id)
);

create table if not exists badge_defs (
  id text primary key,
  group_id text references groups (id) on delete cascade,
  title text not null,
  hint text not null,
  condition_key text not null
);

create table if not exists badge_earned (
  user_id text not null,
  badge_id text not null,
  group_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, badge_id, group_id)
);

create table if not exists breath_log (
  id serial primary key,
  user_id text not null,
  meditation_id text not null,
  created_at timestamptz not null default now()
);

insert into books (id, title, author, about, category) values
  ('hill', 'Думай и богатей', 'Наполеон Хилл', 'Как держать желание цели, пока оно не станет делом.', 'money'),
  ('clear', 'Атомные привычки', 'Джеймс Клир', 'Маленькие повторения, из которых собирается характер.', 'habits'),
  ('clason', 'Самый богатый человек в Вавилоне', 'Джордж Клейсон', 'Простые денежные правила, которые не устаревают.', 'money'),
  ('covey', '7 навыков высокоэффективных людей', 'Стивен Кови', 'Сначала характер, потом результат.', 'mind'),
  ('frankl', 'Человек в поисках смысла', 'Виктор Франкл', 'Зачем вставать, когда трудно.', 'mind'),
  ('newport', 'Глубокая работа', 'Кэл Ньюпорт', 'Как защищать внимание для настоящей работы.', 'mind'),
  ('camp', 'Сначала скажите НЕТ', 'Джим Кэмп', 'Переговоры без суеты и лишних уступок.', 'money'),
  ('dweck', 'Гибкое сознание', 'Кэрол Дуэк', 'Ошибки как материал, а не приговор.', 'mind')
on conflict (id) do nothing;

insert into quotes (body, author)
select * from (values
  ('Сделанное вслух обязательство уже наполовину выполнено.', 'Круг'),
  ('Не геройство на встрече, а честный отчёт двигает группу.', 'Круг'),
  ('Одна ясная цель на неделю лучше десяти туманных.', 'Круг'),
  ('Горячий стул нужен не для оценки, а для следующего шага.', 'Круг'),
  ('Маленький ход, который видит круг, не теряется.', 'Круг'),
  ('Спросить «почему не вышло» важнее, чем сделать вид, что вышло.', 'Круг'),
  ('Встреча начинается до встречи: с отметки, что сделано.', 'Круг')
) as seed(body, author)
where not exists (select 1 from quotes);

insert into badge_defs (id, title, hint, condition_key) values
  ('first_goal', 'Первая цель', 'Поставьте цель в одном из направлений.', 'first_goal'),
  ('first_done', 'Первое обязательство', 'Отметьте обязательство как сделанное.', 'first_done'),
  ('clean_week', 'Неделя без пропусков', 'Закройте все обязательства недели без «не получилось».', 'clean_week'),
  ('five_meetings', '5 встреч подряд', 'Отметьтесь на пяти встречах.', 'five_meetings'),
  ('ten_done', '10 обязательств', 'Выполните десять обязательств.', 'ten_done'),
  ('hot_seat', 'Горячий стул', 'Один раз расскажите свою задачу кругу.', 'hot_seat'),
  ('mentor', 'Наставник', 'Оставьте совет на чужом горячем стуле.', 'mentor'),
  ('goal_done', 'Цель достигнута', 'Доведите свою цель до 100%.', 'goal_done'),
  ('bookworm', 'Книжный червь', 'Отметьте три книги как прочитанные.', 'bookworm'),
  ('breath', 'Мастер дыхания', 'Пройдите десять дыхательных практик.', 'breath')
on conflict (id) do nothing;
