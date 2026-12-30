import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Providers } from "./app/providers";
import {
  RequireAuth,
  RequireSuperAdmin,
} from "@shared/features/auth/guards";
import { LoginPage } from "@shared/features/auth/LoginPage";
import { ForgotPasswordPage } from "@shared/features/auth/ForgotPasswordPage";
import { ResetPasswordPage } from "@shared/features/auth/ResetPasswordPage";
import { AdminLayout } from "./features/admin/AdminLayout";
import { AdminDashboard } from "./features/admin/AdminDashboard";
import { UsersPage } from "./features/admin/UsersPage";
import { OrgsPage } from "./features/admin/OrgsPage";
import { CredentialQueuePage } from "./features/admin/CredentialQueuePage";
import { ChainsPage } from "./features/admin/ChainsPage";
import { RewardPolicyPage } from "./features/admin/RewardPolicyPage";
import { RewardRedemptionsPage } from "./features/admin/RewardRedemptionsPage";
import { PaymentsPage } from "./features/admin/PaymentsPage";
import { ReportsPage } from "./features/admin/ReportsPage";
import { WaitlistPage } from "./features/admin/WaitlistPage";
import { VerificationQueuePage } from "./features/admin/VerificationQueuePage";
import { VerificationDetailPage } from "./features/admin/VerificationDetailPage";
import { Forbidden } from "./pages/Forbidden";
import { NotFound } from "./pages/NotFound";

export default function App() {
  return (
    <Providers>
      <BrowserRouter>
        <Routes>
          {/* Root redirects to admin dashboard */}
          <Route path="/" element={<Navigate to="/admin" replace />} />
          <Route path="/login" element={<LoginPage showSignupLink={false} />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/forbidden" element={<Forbidden />} />

          <Route
            element={
              <RequireAuth>
                <RequireSuperAdmin>
                  <AdminLayout />
                </RequireSuperAdmin>
              </RequireAuth>
            }
          >
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<UsersPage />} />
            <Route path="/admin/orgs" element={<OrgsPage />} />
            <Route path="/admin/credentials" element={<CredentialQueuePage />} />
            <Route path="/admin/chains" element={<ChainsPage />} />
            <Route path="/admin/rewards" element={<RewardPolicyPage />} />
            <Route path="/admin/rewards/redemptions" element={<RewardRedemptionsPage />} />
            <Route path="/admin/payments" element={<PaymentsPage />} />
            <Route path="/admin/reports" element={<ReportsPage />} />
            <Route path="/admin/waitlist" element={<WaitlistPage />} />
            <Route path="/admin/verification" element={<VerificationQueuePage />} />
            <Route path="/admin/verification/:workerId" element={<VerificationDetailPage />} />
          </Route>

          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </BrowserRouter>
    </Providers>
  );
}
