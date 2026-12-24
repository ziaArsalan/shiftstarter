import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Providers } from "./app/providers";
import { AppShell, type NavItem } from "@shared/components/AppShell";
import {
  RequireAuth,
  RequireOrg,
  RequireOrgOwner,
  RequireProvisioned,
  RequireWorker,
} from "@shared/features/auth/guards";
import { LoginPage } from "@shared/features/auth/LoginPage";
import { ForgotPasswordPage } from "@shared/features/auth/ForgotPasswordPage";
import { ResetPasswordPage } from "@shared/features/auth/ResetPasswordPage";
import { ConfirmEmailPage } from "@shared/features/auth/ConfirmEmailPage";
import { RegisterPage } from "./features/auth/RegisterPage";
import { OnboardingPage } from "./features/auth/OnboardingPage";
import { RegistrationWizard } from "./features/registration/RegistrationWizard";
import { WorkerDashboard } from "./features/worker/WorkerDashboard";
import { WorkerProfilePage } from "./features/worker/ProfilePage";
import { CredentialsPage } from "./features/worker/CredentialsPage";
import { OrgDashboard } from "./features/org/OrgDashboard";
import { OrgProfilePage } from "./features/org/OrgProfilePage";
import { MembersPage } from "./features/org/MembersPage";
import { OrgShell } from "./features/org/OrgShell";
import { UnsubscribePage } from "./features/consent/UnsubscribePage";
import { AcceptInvitePage } from "./features/invitations/AcceptInvitePage";
import { LocationsPage } from "./features/org/LocationsPage";
import { OrgShiftsPage } from "./features/shifts/OrgShiftsPage";
import { ShiftFormPage } from "./features/shifts/ShiftFormPage";
import { OrgShiftDetailPage } from "./features/shifts/OrgShiftDetailPage";
import { BookingDetailPage, BookingsPage } from "./features/bookings/BookingsPage";
import { NotificationBell } from "./features/notifications/NotificationBell";
import { NotificationsPage } from "./features/notifications/NotificationsPage";
import { MessagesLink, MessagesPage } from "./features/messages/MessagesPage";
import { ShiftSearchPage } from "./features/search/ShiftSearchPage";
import { WorkerShiftDetailPage } from "./features/search/WorkerShiftDetailPage";
import { MyApplicationsPage } from "./features/applications/MyApplicationsPage";
import { AvailabilityPage } from "./features/availability/AvailabilityPage";
import { RewardsPage } from "./features/rewards/RewardsPage";
import { BillingPage } from "./features/payments/BillingPage";
import { PayoutsPage } from "./features/payments/PayoutsPage";
import { Landing } from "./pages/Landing";
import { Forbidden } from "./pages/Forbidden";
import { NotFound } from "./pages/NotFound";

const workerNav: NavItem[] = [
  { to: "/worker", label: "Dashboard", end: true },
  { to: "/worker/shifts", label: "Find shifts" },
  { to: "/worker/applications", label: "Applications" },
  { to: "/worker/bookings", label: "Bookings" },
  { to: "/worker/payouts", label: "Pay" },
  { to: "/worker/rewards", label: "Rewards" },
  { to: "/worker/availability", label: "Availability" },
  { to: "/worker/profile", label: "Profile" },
  { to: "/worker/credentials", label: "Credentials" },
];

export default function App() {
  return (
    <Providers>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/confirm-email" element={<ConfirmEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/forbidden" element={<Forbidden />} />
          {/* Organization invitation link from the email; handles signed-out visitors itself. */}
          <Route path="/invite/accept" element={<AcceptInvitePage />} />
          <Route path="/unsubscribe" element={<UnsubscribePage />} />

          <Route
            path="/onboarding"
            element={
              <RequireAuth>
                <OnboardingPage />
              </RequireAuth>
            }
          />
          <Route
            path="/register/wizard"
            element={
              <RequireAuth>
                <RegistrationWizard />
              </RequireAuth>
            }
          />

          {/* Worker area */}
          <Route
            element={
              <RequireAuth>
                <RequireProvisioned>
                  <RequireWorker>
                    <AppShell
                      items={workerNav}
                      headerExtras={
                        <>
                          <MessagesLink area="worker" />
                          <NotificationBell area="worker" />
                        </>
                      }
                    />
                  </RequireWorker>
                </RequireProvisioned>
              </RequireAuth>
            }
          >
            <Route path="/worker" element={<WorkerDashboard />} />
            <Route path="/worker/shifts" element={<ShiftSearchPage />} />
            <Route path="/worker/shifts/:id" element={<WorkerShiftDetailPage />} />
            <Route path="/worker/applications" element={<MyApplicationsPage />} />
            <Route path="/worker/bookings" element={<BookingsPage scope="worker" />} />
            <Route path="/worker/bookings/:id" element={<BookingDetailPage scope="worker" />} />
            <Route path="/worker/payouts" element={<PayoutsPage />} />
            <Route path="/worker/rewards" element={<RewardsPage holder="worker" />} />
            <Route path="/worker/availability" element={<AvailabilityPage />} />
            <Route path="/worker/messages" element={<MessagesPage area="worker" />} />
            <Route path="/worker/notifications" element={<NotificationsPage area="worker" />} />
            <Route path="/worker/profile" element={<WorkerProfilePage />} />
            <Route path="/worker/credentials" element={<CredentialsPage />} />
          </Route>

          {/* Organization area */}
          <Route
            element={
              <RequireAuth>
                <RequireProvisioned>
                  <RequireOrg>
                    <OrgShell />
                  </RequireOrg>
                </RequireProvisioned>
              </RequireAuth>
            }
          >
            <Route path="/org" element={<OrgDashboard />} />
            <Route path="/org/shifts" element={<OrgShiftsPage />} />
            <Route path="/org/shifts/new" element={<ShiftFormPage />} />
            <Route path="/org/shifts/:id" element={<OrgShiftDetailPage />} />
            <Route path="/org/shifts/:id/edit" element={<ShiftFormPage />} />
            <Route path="/org/bookings" element={<BookingsPage scope="org" />} />
            <Route path="/org/bookings/:id" element={<BookingDetailPage scope="org" />} />
            <Route path="/org/messages" element={<MessagesPage area="org" />} />
            <Route path="/org/notifications" element={<NotificationsPage area="org" />} />
            <Route
              path="/org/billing"
              element={
                <RequireOrgOwner>
                  <BillingPage />
                </RequireOrgOwner>
              }
            />
            <Route
              path="/org/rewards"
              element={
                <RequireOrgOwner>
                  <RewardsPage holder="organization" />
                </RequireOrgOwner>
              }
            />
            <Route
              path="/org/profile"
              element={
                <RequireOrgOwner>
                  <OrgProfilePage />
                </RequireOrgOwner>
              }
            />
            <Route
              path="/org/members"
              element={
                <RequireOrgOwner>
                  <MembersPage />
                </RequireOrgOwner>
              }
            />
            <Route path="/org/locations" element={<LocationsPage />} />
          </Route>

          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </BrowserRouter>
    </Providers>
  );
}
