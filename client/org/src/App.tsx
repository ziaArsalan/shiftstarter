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
import { RegisterPage } from "./features/auth/RegisterPage";
import { OnboardingPage } from "./features/auth/OnboardingPage";
import { WorkerDashboard } from "./features/worker/WorkerDashboard";
import { WorkerProfilePage } from "./features/worker/ProfilePage";
import { CredentialsPage } from "./features/worker/CredentialsPage";
import { OrgDashboard } from "./features/org/OrgDashboard";
import { OrgProfilePage } from "./features/org/OrgProfilePage";
import { MembersPage } from "./features/org/MembersPage";
import { LocationsPage } from "./features/org/LocationsPage";
import { Landing } from "./pages/Landing";
import { Forbidden } from "./pages/Forbidden";
import { NotFound } from "./pages/NotFound";

const workerNav: NavItem[] = [
  { to: "/worker", label: "Dashboard", end: true },
  { to: "/worker/profile", label: "Profile" },
  { to: "/worker/credentials", label: "Credentials" },
];

const orgNav: NavItem[] = [
  { to: "/org", label: "Dashboard", end: true },
  { to: "/org/profile", label: "Organization" },
  { to: "/org/members", label: "Members" },
  { to: "/org/locations", label: "Locations" },
];

export default function App() {
  return (
    <Providers>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/forbidden" element={<Forbidden />} />

          <Route
            path="/onboarding"
            element={
              <RequireAuth>
                <OnboardingPage />
              </RequireAuth>
            }
          />

          {/* Worker area */}
          <Route
            element={
              <RequireAuth>
                <RequireProvisioned>
                  <RequireWorker>
                    <AppShell items={workerNav} />
                  </RequireWorker>
                </RequireProvisioned>
              </RequireAuth>
            }
          >
            <Route path="/worker" element={<WorkerDashboard />} />
            <Route path="/worker/profile" element={<WorkerProfilePage />} />
            <Route path="/worker/credentials" element={<CredentialsPage />} />
          </Route>

          {/* Organization area */}
          <Route
            element={
              <RequireAuth>
                <RequireProvisioned>
                  <RequireOrg>
                    <AppShell items={orgNav} />
                  </RequireOrg>
                </RequireProvisioned>
              </RequireAuth>
            }
          >
            <Route path="/org" element={<OrgDashboard />} />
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
