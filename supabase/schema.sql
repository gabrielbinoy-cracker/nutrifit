-- NutriFit schema. Run once in the Supabase SQL editor, then seed.sql.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check (length(full_name) between 1 and 80),
  age int check (age between 18 and 120),
  height_cm numeric check (height_cm between 80 and 250),
  weight_kg numeric check (weight_kg between 20 and 350),
  activity_level text, dietary_preference text, allergies text, restrictions text, preferences text,
  updated_at timestamptz not null default now());

create table public.user_preferences (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  water_goal_ml int not null default 2000 check (water_goal_ml between 1000 and 4000),
  water_reminders jsonb not null default '[{"id":"w1","label":"Morning","time":"08:00","on":false},{"id":"w2","label":"Midday","time":"12:00","on":false},{"id":"w3","label":"Afternoon","time":"15:30","on":false},{"id":"w4","label":"Evening","time":"18:30","on":false}]',
  skin_reminders jsonb not null default '[{"id":"morning","label":"Morning","time":"07:30","on":false},{"id":"night","label":"Night","time":"21:30","on":false}]',
  timezone text not null default 'Asia/Kolkata',
  push_subscription jsonb);

create table public.food_database (
  id bigint generated always as identity primary key,
  name text not null unique, category text not null,
  serving_label text not null, serving_g numeric not null check (serving_g > 0),
  piece_g numeric, cup_g numeric,
  nutrients jsonb not null,            -- per 100 g; null = unavailable
  source text not null,
  owner uuid references auth.users on delete cascade);  -- null = shared catalogue

create table public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  log_date date not null,
  meal_type text not null check (meal_type in ('breakfast','morning_snack','lunch','evening_snack','dinner')),
  name text not null check (length(name) between 1 and 120),
  grams numeric check (grams > 0 and grams <= 5000),
  nutrients jsonb not null,            -- amounts for THIS entry
  method text not null check (method in ('scan','search','type','manual','repeat')),
  source text,
  created_at timestamptz not null default now());
create index on public.food_logs (user_id, log_date);

create table public.meals (           -- saved frequent meals
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, items jsonb not null, created_at timestamptz not null default now());

create table public.nutrition_logs (  -- daily totals, maintained by trigger
  user_id uuid not null references auth.users on delete cascade,
  log_date date not null, totals jsonb not null, items int not null,
  primary key (user_id, log_date));

create function public.refresh_nutrition_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid; d date;
begin
  for u, d in select distinct x.user_id, x.log_date from (
      select (to_jsonb(new)->>'user_id')::uuid user_id, (to_jsonb(new)->>'log_date')::date log_date
      union all select (to_jsonb(old)->>'user_id')::uuid, (to_jsonb(old)->>'log_date')::date) x
    where x.user_id is not null
  loop
    delete from nutrition_logs where user_id = u and log_date = d;
    insert into nutrition_logs (user_id, log_date, totals, items)
    select u, d,
      coalesce((select jsonb_object_agg(key, total) from (
         select e.key, sum((e.value #>> '{}')::numeric) total
         from food_logs f, jsonb_each(f.nutrients) e
         where f.user_id = u and f.log_date = d and jsonb_typeof(e.value) = 'number'
         group by e.key) s), '{}'), count(*)
    from food_logs where user_id = u and log_date = d having count(*) > 0;
  end loop;
  return null;
end $$;
create trigger food_logs_totals after insert or update or delete on public.food_logs
  for each row execute function public.refresh_nutrition_log();

create table public.hydration_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  log_date date not null,
  amount_ml int not null default 0 check (amount_ml between 0 and 2000),
  reminder_id text,                    -- set when a reminder is marked done
  created_at timestamptz not null default now());
create index on public.hydration_logs (user_id, log_date);

create table public.skincare_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  routine text not null check (routine in ('morning','night')),
  name text not null check (length(name) between 1 and 100),
  optional boolean not null default false,
  position int not null default 0, active boolean not null default true,
  deleted boolean not null default false);

create table public.skincare_logs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  product_id uuid not null references public.skincare_products on delete cascade,
  log_date date not null, completed_at timestamptz not null default now(),
  primary key (user_id, product_id, log_date));

create table public.ai_usage (         -- daily cap on paid AI calls
  user_id uuid not null references auth.users on delete cascade,
  day date not null default current_date, calls int not null default 0,
  primary key (user_id, day));
create function public.use_ai_quota(max_calls int) returns boolean
language sql security definer set search_path = public as $$
  insert into ai_usage (user_id, calls) values (auth.uid(), 1)
  on conflict (user_id, day) do update set calls = ai_usage.calls + 1 where ai_usage.calls < max_calls
  returning true $$;
create table public.push_sent (user_id uuid not null references auth.users on delete cascade,
  day date not null, reminder_id text not null, primary key (user_id, day, reminder_id));

-- Default routine for every new account
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into user_preferences (user_id) values (new.id);
  insert into skincare_products (user_id, routine, name, optional, position, active) values
    (new.id,'morning','Minimalist Niacinamide 10% Serum',false,1,true),
    (new.id,'morning','Moisturizer',false,2,true),
    (new.id,'morning','Sunscreen (optional step)',true,3,true),
    (new.id,'night','Night Moisturizer',false,1,true);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Row Level Security
alter table public.profiles enable row level security;
create policy own on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
do $$ declare t text; begin
  foreach t in array array['user_preferences','food_logs','meals','hydration_logs','skincare_products'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
alter table public.skincare_logs enable row level security;
create policy own on public.skincare_logs for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.skincare_products p where p.id = product_id and p.user_id = auth.uid()));
alter table public.nutrition_logs enable row level security;
create policy read_own on public.nutrition_logs for select to authenticated using (user_id = auth.uid());
alter table public.food_database enable row level security;
create policy read on public.food_database for select to authenticated using (owner is null or owner = auth.uid());
create policy write_own on public.food_database for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
alter table public.ai_usage enable row level security;
alter table public.push_sent enable row level security;

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;
revoke execute on function public.use_ai_quota(int) from public, anon;
grant execute on function public.use_ai_quota(int) to authenticated;
