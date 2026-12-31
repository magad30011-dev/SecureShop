-- SecureShop security fixes (2026-12-31)
-- Run in Supabase SQL Editor BEFORE merging the frontend change that calls
-- place_order(). Review first: table/column names are inferred from the app
-- code (products, profiles, user_roles, orders, order_items, security_logs).
--
-- IMPORTANT: RLS policies are OR-ed together. If older permissive policies
-- exist (e.g. "allow all"), they keep granting access even after this file.
-- Inspect them first and drop the permissive ones manually:
--   select schemaname, tablename, policyname, roles, cmd, qual, with_check
--   from pg_policies where schemaname = 'public' order by tablename, policyname;

-- Helper: is the current user an admin? (security definer avoids RLS recursion)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

alter table public.products      enable row level security;
alter table public.profiles      enable row level security;
alter table public.user_roles    enable row level security;
alter table public.orders        enable row level security;
alter table public.order_items   enable row level security;
alter table public.security_logs enable row level security;

-- products: public catalogue, admin-only writes
drop policy if exists "products_select_public" on public.products;
create policy "products_select_public" on public.products
  for select to anon, authenticated using (true);
drop policy if exists "products_write_admin" on public.products;
create policy "products_write_admin" on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- profiles: own row or admin
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
drop policy if exists "profiles_delete_admin" on public.profiles;
create policy "profiles_delete_admin" on public.profiles
  for delete to authenticated using (public.is_admin());

-- user_roles: read own role (or admin reads all); ONLY admin writes.
-- This is what stops a normal user promoting themselves to admin.
drop policy if exists "user_roles_select_own_or_admin" on public.user_roles;
create policy "user_roles_select_own_or_admin" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "user_roles_write_admin" on public.user_roles;
create policy "user_roles_write_admin" on public.user_roles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- orders / order_items: read own (or admin); no direct client inserts.
-- Orders are created only by place_order() below, which recomputes prices.
drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists "orders_update_admin" on public.orders;
create policy "orders_update_admin" on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "orders_delete_admin" on public.orders;
create policy "orders_delete_admin" on public.orders
  for delete to authenticated using (public.is_admin());

drop policy if exists "order_items_select_own_or_admin" on public.order_items;
create policy "order_items_select_own_or_admin" on public.order_items
  for select to authenticated using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id and o.user_id = auth.uid()
    )
  );
drop policy if exists "order_items_write_admin" on public.order_items;
create policy "order_items_write_admin" on public.order_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- security_logs: admin reads; signed-in users may append bounded events.
-- (Anonymous inserts are not allowed: they enable log flooding/spoofing.)
drop policy if exists "security_logs_select_admin" on public.security_logs;
create policy "security_logs_select_admin" on public.security_logs
  for select to authenticated using (public.is_admin());
drop policy if exists "security_logs_insert_authenticated" on public.security_logs;
create policy "security_logs_insert_authenticated" on public.security_logs
  for insert to authenticated with check (
    char_length(coalesce(level, '')) <= 20
    and char_length(coalesce(type, '')) <= 50
    and char_length(coalesce(message, '')) <= 500
    and char_length(coalesce(source, '')) <= 100
  );
drop policy if exists "security_logs_delete_admin" on public.security_logs;
create policy "security_logs_delete_admin" on public.security_logs
  for delete to authenticated using (public.is_admin());

-- place_order: the only way to create an order. Prices and stock come from
-- the products table, never from the client. Runs atomically.
create or replace function public.place_order(items jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_order_id bigint;
  v_total numeric := 0;
  v_item jsonb;
  v_product record;
  v_qty int;
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  if items is null or jsonb_typeof(items) <> 'array'
     or jsonb_array_length(items) = 0 or jsonb_array_length(items) > 50 then
    raise exception 'invalid items';
  end if;

  insert into public.orders (user_id, total, status)
  values (v_user, 0, 'pending')
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(items) loop
    v_qty := coalesce((v_item ->> 'quantity')::int, 0);
    if v_qty < 1 or v_qty > 99 then
      raise exception 'invalid quantity';
    end if;

    select id, name, price, stock into v_product
    from public.products
    where id = (v_item ->> 'product_id')::bigint
    for update;

    if not found then
      raise exception 'product not found';
    end if;
    if v_product.stock < v_qty then
      raise exception 'insufficient stock for %', v_product.name;
    end if;

    update public.products set stock = stock - v_qty where id = v_product.id;

    insert into public.order_items (order_id, product_id, name, price, quantity)
    values (v_order_id, v_product.id, v_product.name, v_product.price, v_qty);

    v_total := v_total + (v_product.price * v_qty);
  end loop;

  update public.orders set total = v_total where id = v_order_id;
  return v_order_id;
end;
$$;

revoke all on function public.place_order(jsonb) from public, anon;
grant execute on function public.place_order(jsonb) to authenticated;
