-- Organization invitations (ADR-018) — RLS. Mirror of the RLS section of
-- prisma/migrations/20261208120000_org_invitations/migration.sql.
--
-- RLS is enabled with NO policy and no grant to `authenticated`: the table holds
-- acceptance-token hashes and invited addresses, so it is fully denied on the
-- direct client path and reached only through the Express API.
alter table "OrganizationInvitation" enable row level security;
