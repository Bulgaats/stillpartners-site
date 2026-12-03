-- Optional legacy snapshots must not erase invoices already registered in Office.
-- Preserve hosted document IDs so original approvals and allocations still join.
create function office_private.retain_hosted_claims() returns trigger
language plpgsql security invoker set search_path='' as $$
declare previous jsonb; result jsonb; hosted jsonb; item jsonb; duplicate_id text;
begin
 if not (new.payload ? 'documents') or jsonb_typeof(new.payload->'documents') is distinct from 'array' then
  return new;
 end if;
 perform pg_advisory_xact_lock(917263);
 select payload->'documents' into previous from public.office_invoice_snapshots order by exported_at desc,id desc limit 1;
 if previous is null then return new; end if;
 select coalesce(jsonb_agg(d),'[]'::jsonb) into hosted from jsonb_array_elements(previous) d
  where coalesce(d->>'sourceHash','')~'^[a-f0-9]{64}$' and d->>'id'='GMAIL-'||(d->>'sourceHash')
  and not exists(select 1 from jsonb_array_elements(new.payload->'documents') z where z->>'id'=d->>'id');
 if jsonb_array_length(hosted)=0 then return new; end if;
 result:='[]'::jsonb;
 for item in select v from jsonb_array_elements(new.payload->'documents') v loop
  select d->>'id' into duplicate_id from jsonb_array_elements(hosted) d where d->>'sourceHash'=item->>'sourceHash' limit 1;
  if duplicate_id is not null then
   item:=jsonb_set(item,'{duplicateOf}',to_jsonb(duplicate_id),true);
  end if;
  result:=result||jsonb_build_array(item);
 end loop;
 if jsonb_array_length(result)+jsonb_array_length(hosted)>10000 then raise exception 'Invoice register size limit reached'; end if;
 new.payload:=jsonb_set(new.payload,'{documents}',result||hosted);
 return new;
end;
$$;
revoke all on function office_private.retain_hosted_claims() from public,anon,authenticated;
create trigger preserve_registered_office_claims before insert on public.office_invoice_snapshots
for each row execute function office_private.retain_hosted_claims();
