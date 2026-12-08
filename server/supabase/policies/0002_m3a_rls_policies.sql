-- ShiftStarter — Row-Level Security policies for M3a tables (ADR-017).
--
-- Same model as 0001: RLS is authoritative for the DIRECT supabase-js /
-- PostgREST client path; the Express API connects as the table-owner role
-- (bypasses RLS) and enforces tenant scoping in its services. Policies here are
-- defense-in-depth. Reuses the helpers from 0001 (public.is_super_admin,
-- public.is_org_member). Idempotent: safe to re-run.
--
-- Like "Application", these tables are reached only via Express today: no
-- GRANT to `authenticated` is issued, so the client path is fully denied even
-- though the SELECT policies below describe who WOULD see which rows if a grant
-- is ever added. There are no INSERT/UPDATE/DELETE policies — all writes go
-- through Express (and "ShiftEvent" is append-only).

alter table "ShiftChangeRequest" enable row level security;
alter table "ShiftEvent"         enable row level security;

-- ShiftChangeRequest: members of the org that owns the shift, the worker the
-- request belongs to, or super admin.
drop policy if exists change_request_select on "ShiftChangeRequest";
create policy change_request_select on "ShiftChangeRequest"
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from "Shift" s
      where s.id = "ShiftChangeRequest"."shiftId"
        and public.is_org_member(s."organizationId")
    )
    or exists (
      select 1 from "WorkerProfile" w
      where w.id = "ShiftChangeRequest"."workerId" and w."profileId" = auth.uid()
    )
  );

-- ShiftEvent: members of the org that owns the shift, or super admin. A worker
-- sees only events tied to their own application / booking / change request
-- (never other applicants' events on the same shift).
drop policy if exists shift_event_select on "ShiftEvent";
create policy shift_event_select on "ShiftEvent"
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from "Shift" s
      where s.id = "ShiftEvent"."shiftId"
        and public.is_org_member(s."organizationId")
    )
    or exists (
      select 1 from "Application" a
      join "WorkerProfile" w on w.id = a."workerId"
      where a.id = "ShiftEvent"."applicationId" and w."profileId" = auth.uid()
    )
    or exists (
      select 1 from "Booking" b
      join "WorkerProfile" w on w.id = b."workerId"
      where b.id = "ShiftEvent"."bookingId" and w."profileId" = auth.uid()
    )
    or exists (
      select 1 from "ShiftChangeRequest" r
      join "WorkerProfile" w on w.id = r."workerId"
      where r.id = "ShiftEvent"."changeRequestId" and w."profileId" = auth.uid()
    )
  );
