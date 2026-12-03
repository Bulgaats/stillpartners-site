-- Record allocations for ONE completed bank transfer; no bank operation.
-- Both allocations commit together through the existing locked paid checks.
create function public.office_record_paid_pair(p_digest text,p_day date,p_reference text,p_pair jsonb)
returns uuid[] language plpgsql security invoker set search_path='' as $$
declare s jsonb; a jsonb; b jsonb; r jsonb; first_doc jsonb; second_doc jsonb; row_doc jsonb; out_ids uuid[]:='{}'; memo text;
begin
 if auth.uid() is null or not public.is_admin() then raise exception 'Finance admin access required'; end if;
 if p_day is null or p_day>(now() at time zone 'Australia/Perth')::date
   or coalesce(p_digest,'')!~'^[a-f0-9]{64}$' or length(coalesce(p_reference,''))>500
   or jsonb_typeof(p_pair) is distinct from 'array' then raise exception 'Invalid transfer details'; end if;
 if jsonb_array_length(p_pair)<>2 then raise exception 'Select exactly two invoices'; end if;
 a:=p_pair->0; b:=p_pair->1;
 if nullif(a->>'documentId','') is null or nullif(b->>'documentId','') is null
   or a->>'documentId'=b->>'documentId' then raise exception 'Select two different invoices'; end if;
 perform pg_advisory_xact_lock(917263);
 select payload into s from public.office_invoice_snapshots where source_digest=p_digest;
 select x into first_doc from jsonb_array_elements(s->'documents') x where x->>'id'=a->>'documentId';
 select x into second_doc from jsonb_array_elements(s->'documents') x where x->>'id'=b->>'documentId';
 if first_doc is null or second_doc is null
   or nullif(first_doc->>'supplierId','') is null or first_doc->>'supplierId' is distinct from second_doc->>'supplierId'
   or nullif(first_doc->>'abn','') is null or first_doc->>'abn' is distinct from second_doc->>'abn'
   then raise exception 'Both invoices must belong to the same verified supplier'; end if;
 memo:='Owner confirmed one bank transfer for both invoices.'||
  case when nullif(p_reference,'') is null then '' else ' Reference: '||p_reference end;
 for r in select v from jsonb_array_elements(p_pair) v order by v->>'documentId' loop
  row_doc:=case when r->>'documentId'=first_doc->>'id' then first_doc else second_doc end;
  if row_doc->>'sourceHash' is not null and row_doc->'historicalClosure'->>'source_hash'=row_doc->>'sourceHash' then
   raise exception 'Archived invoices cannot be paid again';
  end if;
  if (r->>'amount')::bigint is distinct from (row_doc->>'amountCents')::bigint-(r->>'expectedPaid')::bigint
   then raise exception 'Both amounts must match the full remaining balances'; end if;
  out_ids:=array_append(out_ids,office_private.mark_invoice_paid(
   (r->>'id')::uuid,(r->>'reviewId')::uuid,r->>'documentId',p_digest,(r->>'amount')::bigint,
   p_day,memo,'Owner approved by recording one completed transfer for both invoices.',(r->>'expectedPaid')::bigint));
 end loop;
 return out_ids;
end;
$$;
revoke all on function public.office_record_paid_pair(text,date,text,jsonb) from public,anon;
grant execute on function public.office_record_paid_pair(text,date,text,jsonb) to authenticated;
