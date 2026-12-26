import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Card, CardTitle } from "@shared/components/Card";
import { Badge } from "@shared/components/Badge";
import { Spinner } from "@shared/components/Spinner";
import { useAuth } from "@shared/features/auth/AuthContext";
import { SameDaySwitch } from "../availability/SameDaySwitch";
import { RatingsCard } from "../reviews/Reviews";
import { WORKER_ROLE_LABELS, type Credential } from "@shared/lib/types";

export function WorkerDashboard() {
  const { me } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["worker-credentials"],
    queryFn: () => api<{ credentials: Credential[] }>("/workers/me/credentials"),
  });

  const credentials = data?.credentials ?? [];
  const approved = credentials.filter((c) => c.status === "APPROVED").length;
  const pending = credentials.filter((c) => c.status === "PENDING").length;
  const name = me?.profile?.fullName;
  const role = me?.worker?.workerRole;

  const regStatus = me?.worker?.registrationStatus;

  return (
    <div className="space-y-6">
      {regStatus && regStatus !== "VERIFIED" && (
        <div className={`rounded-lg border p-4 ${
          regStatus === "SUBMITTED" || regStatus === "PENDING_REVIEW"
            ? "border-amber-200 bg-amber-50"
            : regStatus === "NEEDS_ATTENTION"
              ? "border-red-200 bg-red-50"
              : "border-blue-200 bg-blue-50"
        }`}>
          <p className={`font-semibold ${
            regStatus === "NEEDS_ATTENTION" ? "text-red-700" : regStatus === "SUBMITTED" || regStatus === "PENDING_REVIEW" ? "text-amber-700" : "text-blue-700"
          }`}>
            {regStatus === "SUBMITTED" || regStatus === "PENDING_REVIEW"
              ? "Registration under review"
              : regStatus === "NEEDS_ATTENTION"
                ? "Registration needs attention"
                : "Complete your registration"}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {regStatus === "SUBMITTED" || regStatus === "PENDING_REVIEW"
              ? "A Shift Starter admin is reviewing your registration. You'll be notified once verified."
              : regStatus === "NEEDS_ATTENTION"
                ? "An admin returned your registration for corrections. Please update and resubmit."
                : "Finish your registration to start applying to shifts and earn your $5 signup bonus."}
          </p>
          {regStatus !== "SUBMITTED" && regStatus !== "PENDING_REVIEW" && (
            <Link
              to="/register/wizard"
              className="mt-2 inline-block text-sm font-semibold text-brand-blue hover:underline"
            >
              {regStatus === "NEEDS_ATTENTION" ? "Fix and resubmit →" : "Continue registration →"}
            </Link>
          )}
        </div>
      )}
      <div>
        <h1 className="text-2xl font-bold text-brand-navy">
          Welcome{name ? `, ${name}` : ""}
        </h1>
        <p className="mt-1 text-slate-600">
          {role ? WORKER_ROLE_LABELS[role] : "Keep your profile and credentials up to date."}
        </p>
      </div>

      {regStatus === "VERIFIED" && <SameDaySwitch />}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-slate-500">Credentials</p>
          <p className="mt-1 text-3xl font-bold text-brand-navy">
            {isLoading ? <Spinner /> : credentials.length}
          </p>
        </Card>
        <Card>
          <p className="text-sm text-slate-500">Approved</p>
          <p className="mt-1 text-3xl font-bold text-green-600">{approved}</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-500">Pending review</p>
          <p className="mt-1 text-3xl font-bold text-amber-600">{pending}</p>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardTitle>Your profile</CardTitle>
          <p className="mb-4 text-sm text-slate-600">
            {me?.worker
              ? [
                  role ? WORKER_ROLE_LABELS[role] : null,
                  me.worker.yearsExperience != null
                    ? `${me.worker.yearsExperience} yrs experience`
                    : null,
                  [me.worker.city, me.worker.state].filter(Boolean).join(", ") || null,
                  me.worker.province ? `Province: ${me.worker.province}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Add your role, location, and skills."}
          </p>
          <Link to="/worker/profile" className="text-sm font-semibold text-brand-blue hover:underline">
            Edit profile →
          </Link>
        </Card>
        <Card>
          <CardTitle>Credentials</CardTitle>
          <p className="mb-4 text-sm text-slate-600">
            Upload your license and documents for verification.
          </p>
          {credentials.slice(0, 3).map((c) => (
            <div key={c.id} className="mb-1 flex items-center justify-between text-sm">
              <span className="text-slate-700">{c.type.replace(/_/g, " ")}</span>
              <Badge status={c.status} />
            </div>
          ))}
          <Link
            to="/worker/credentials"
            className="mt-2 inline-block text-sm font-semibold text-brand-blue hover:underline"
          >
            Manage credentials →
          </Link>
        </Card>
        <RatingsCard scope="worker" />
      </div>
    </div>
  );
}
