create table if not exists public.question_reports (
  id bigint generated always as identity primary key,
  question_key text not null,
  question_id bigint,
  subject text not null,
  chapter text not null default '',
  question_no integer,
  year integer,
  attempt text,
  source_section text,
  classes integer[],
  image text not null default '',
  question_type text,
  bank_answer text,
  issues text[] not null default '{}',
  notes text not null default '',
  exam_preset text,
  selected_class text,
  test_question_number integer,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  constraint question_reports_non_empty check (cardinality(issues) > 0 or length(btrim(notes)) > 0),
  constraint question_reports_notes_length check (length(notes) <= 2000)
);

create index if not exists question_reports_status_created_idx
  on public.question_reports (status, created_at desc);

create index if not exists question_reports_question_key_idx
  on public.question_reports (question_key);

create index if not exists question_reports_question_id_idx
  on public.question_reports (question_id);

alter table public.question_reports enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert on table public.question_reports to anon, authenticated;

drop policy if exists "Public can read question reports" on public.question_reports;
create policy "Public can read question reports"
on public.question_reports
for select
to anon, authenticated
using (true);

drop policy if exists "Public can submit open question reports" on public.question_reports;
create policy "Public can submit open question reports"
on public.question_reports
for insert
to anon, authenticated
with check (
  status = 'open'
  and (cardinality(issues) > 0 or length(btrim(notes)) > 0)
);
