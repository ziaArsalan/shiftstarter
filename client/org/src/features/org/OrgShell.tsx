import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AppShell, type NavItem } from "@shared/components/AppShell";
import { useAuth } from "@shared/features/auth/AuthContext";
import { MessagesLink } from "../messages/MessagesPage";
import { NotificationBell } from "../notifications/NotificationBell";

type OrgNavItem = NavItem & { ownerOnly?: boolean };

const orgNav: OrgNavItem[] = [
  { to: "/org", label: "Dashboard", end: true },
  { to: "/org/shifts", label: "Shifts" },
  { to: "/org/bookings", label: "Bookings" },
  { to: "/org/billing", label: "Billing", ownerOnly: true },
  { to: "/org/rewards", label: "Rewards", ownerOnly: true },
  { to: "/org/profile", label: "Organization", ownerOnly: true },
  { to: "/org/members", label: "Members", ownerOnly: true },
  { to: "/org/locations", label: "Locations" },
];

const ROLE_LABEL = { OWNER: "Owner", MANAGER: "Manager" } as const;

/**
 * Active-organization picker, shown only to users who belong to more than one
 * organization. Switching points every org-scoped API call at the chosen
 * organization (X-Organization-Id, see @shared/lib/api), drops all cached data
 * from the previous one and returns to the dashboard — the user's role, and so
 * the pages they may open, can differ between organizations.
 */
export function OrgSwitcher() {
  const { me, activeOrganization, selectOrganization } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const organizations = me?.organizations ?? [];

  if (organizations.length < 2 || !activeOrganization) return null;

  function onChange(organizationId: string) {
    if (organizationId === activeOrganization?.organization.id) return;
    selectOrganization(organizationId);
    // Cancel in-flight requests for the old organization and refetch for the new one.
    void queryClient.resetQueries();
    navigate("/org");
  }

  return (
    <label className="flex items-center">
      <span className="sr-only">Active organization</span>
      <select
        aria-label="Active organization"
        value={activeOrganization.organization.id}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-[9rem] truncate rounded-lg border border-slate-300 bg-white py-1.5 pl-2 pr-7 text-sm font-medium text-brand-navy focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-azure/40 lg:max-w-[14rem]"
      >
        {organizations.map((o) => (
          <option key={o.organization.id} value={o.organization.id}>
            {o.organization.name} ({ROLE_LABEL[o.role]})
          </option>
        ))}
      </select>
    </label>
  );
}

/** Shell of the /org area: navigation for the user's role in the ACTIVE organization. */
export function OrgShell() {
  const { activeOrganization } = useAuth();
  const isOwner = activeOrganization?.role === "OWNER";
  const items = orgNav.filter((item) => isOwner || !item.ownerOnly).map(({ to, label, end }) => ({ to, label, end }));

  return (
    <AppShell
      items={items}
      // Remount the page on a switch so no form or list state from the previous organization survives.
      contentKey={activeOrganization?.organization.id}
      headerExtras={
        <>
          <OrgSwitcher />
          <MessagesLink area="org" />
          <NotificationBell area="org" />
        </>
      }
    />
  );
}
