-- הפרויקט של מחטלו – טבלה משותפת לישיבות ולסט-ליסטים
create table if not exists martelo_docs (
  id text primary key,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table martelo_docs enable row level security;
-- כל מי שיש לו את המפתח (נמצא רק בקישור המוצפן של הלהקה) יכול לקרוא ולכתוב
create policy "band read"  on martelo_docs for select using (true);
create policy "band write" on martelo_docs for insert with check (true);
create policy "band update" on martelo_docs for update using (true) with check (true);
