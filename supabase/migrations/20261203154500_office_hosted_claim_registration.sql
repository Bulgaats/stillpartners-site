-- Append validated Gmail claims without rewriting any registered invoice or payment.
-- The service caller must be the verified work-mail intake server.
create function public.office_append_work_claims(p_expected text,p_next text,p_owner uuid,p_claims jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare current_row public.office_invoice_snapshots%rowtype; merged jsonb; row_doc jsonb; doc_id text; doc_hash text;
 n integer:=0; stamped timestamptz;
begin
 if (select auth.role()) is distinct from 'service_role' then raise exception 'Service access required'; end if;
 if coalesce(p_next,'')!~'^[a-f0-9]{64}$' or p_owner is null
 or jsonb_typeof(p_claims) is distinct from 'array' then raise exception 'Invalid claim batch'; end if;
 if jsonb_array_length(p_claims)>60 then raise exception 'Too many claims for one batch'; end if;
 perform pg_advisory_xact_lock(917263);
 select * into current_row from public.office_invoice_snapshots order by exported_at desc,id desc limit 1;
 if current_row.source_digest is distinct from p_expected then raise exception 'Invoice register changed. Refresh and scan again'; end if;
 merged:=coalesce(current_row.payload->'documents','[]'::jsonb);
 for row_doc in select value from jsonb_array_elements(p_claims) loop
  doc_id:=row_doc->>'id'; doc_hash:=row_doc->>'sourceHash';
  if doc_id is distinct from 'GMAIL-'||doc_hash or coalesce(doc_hash,'')!~'^[a-f0-9]{64}$'
    or row_doc->>'currency' is distinct from 'AUD' or row_doc->>'recordType' is distinct from 'invoice'
    or row_doc->>'paymentStatus' is distinct from 'Unknown' or row_doc->>'paidCents' is distinct from '0'
    or row_doc->>'approved' is distinct from 'false' or row_doc->'payments' is distinct from '[]'::jsonb
    or row_doc?'historicalClosure'
    or coalesce(row_doc->>'source','') !~ '^https://mail\.google\.com/mail/u/work@stillpartners\.net/#all/[a-fA-F0-9]{12,64}$'
    then raise exception 'Untrusted claim'; end if;
  if not exists(select 1 from jsonb_array_elements(merged) d where d->>'id'=doc_id or d->>'sourceHash'=doc_hash) then
   merged:=merged||jsonb_build_array(row_doc);n:=n+1;
  end if;
 end loop;
 if n=0 then return 0; end if;
 if jsonb_array_length(merged)>10000 then raise exception 'Invoice register size limit reached'; end if;
 stamped:=greatest(clock_timestamp(),coalesce(current_row.exported_at+interval '1 microsecond','-infinity'::timestamptz));
 insert into public.office_invoice_snapshots(source_digest,exported_at,imported_by,payload)
 values(p_next,stamped,p_owner,
  coalesce(current_row.payload,jsonb_build_object('account','work@stillpartners.net','version',1,'paymentsComplete',false))
  ||jsonb_build_object('sourceDigest',p_next,'exportedAt',stamped,'documents',merged));
 return n;
end;
$$;
revoke all on function public.office_append_work_claims(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.office_append_work_claims(text,text,uuid,jsonb) to service_role;
