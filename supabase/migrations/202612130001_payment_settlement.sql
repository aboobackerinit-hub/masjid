create function public.settle_course_payment(p_order_id text, p_payment_id text, p_amount_paise bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  payment_row public.payments%rowtype;
  course_days integer;
  calculated_expiry timestamptz;
begin
  select * into payment_row
  from public.payments
  where provider_order_id = p_order_id and provider = 'razorpay'
  for update;

  if not found then
    raise exception 'Payment order not found';
  end if;

  if payment_row.state = 'paid' and payment_row.provider_payment_id = p_payment_id then
    return;
  end if;
  if payment_row.state <> 'pending' then
    raise exception 'Payment is not pending';
  end if;
  if p_amount_paise <> round(payment_row.amount_inr * 100)::bigint then
    raise exception 'Payment amount does not match order';
  end if;
  if p_payment_id is null or length(p_payment_id) > 100 then
    raise exception 'Payment identifier is invalid';
  end if;

  select access_duration_days into course_days from public.courses where id = payment_row.course_id;
  if course_days is not null then
    calculated_expiry := now() + make_interval(days => course_days);
  end if;

  update public.payments
  set state = 'paid', provider_payment_id = p_payment_id, paid_at = now()
  where id = payment_row.id;

  insert into public.enrollments (student_id, course_id, state, expires_at)
  values (payment_row.student_id, payment_row.course_id, 'active', calculated_expiry)
  on conflict (student_id, course_id) do update
  set state = 'active', progress_percent = 0, expires_at = excluded.expires_at,
      enrolled_at = now(), completed_at = null;
end;
$$;

create function public.revoke_refunded_course_payment(p_payment_id text, p_amount_paise bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  payment_row public.payments%rowtype;
begin
  select * into payment_row from public.payments
  where provider_payment_id = p_payment_id and provider = 'razorpay'
  for update;
  if not found then
    raise exception 'Payment not found';
  end if;
  if payment_row.state = 'refunded' then
    return;
  end if;
  if payment_row.state <> 'paid' then
    raise exception 'Only paid transactions can be refunded';
  end if;
  if p_amount_paise < round(payment_row.amount_inr * 100)::bigint then
    return;
  end if;
  if p_amount_paise > round(payment_row.amount_inr * 100)::bigint then
    raise exception 'Refund amount exceeds the course payment';
  end if;

  update public.payments set state = 'refunded' where id = payment_row.id;
  update public.enrollments set state = 'refunded'
  where student_id = payment_row.student_id and course_id = payment_row.course_id;
end;
$$;

revoke all on function public.settle_course_payment(text, text, bigint) from public, anon, authenticated;
revoke all on function public.revoke_refunded_course_payment(text, bigint) from public, anon, authenticated;
grant execute on function public.settle_course_payment(text, text, bigint) to service_role;
grant execute on function public.revoke_refunded_course_payment(text, bigint) to service_role;
