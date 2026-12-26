import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Card } from "@shared/components/Card";
import { Badge } from "@shared/components/Badge";
import { Spinner } from "@shared/components/Spinner";

interface VerificationWorker {
  id: string;
  workerRole: string;
  registrationStatus: string;
  province: string | null;
  updatedAt: string;
  profile: {
    email: string;
    fullName: string | null;
    createdAt: string;
  };
  credentials: {
    id: string;
    type: string;
    status: string;
    fileName: string;
    createdAt: string;
  }[];
  legalDeclarations: {
    questionKey: string;
    answer: boolean;
  }[];
  declarationsToReview: string[];
  unansweredDeclarations: string[];
}

interface VerificationListResponse {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  workers: VerificationWorker[];
}

const ROLE_LABELS: Record<string, string> = {
  PHARMACIST: "Pharmacist",
  PHARMACY_TECHNICIAN: "Pharmacy Technician",
  PHARMACY_ASSISTANT: "Pharmacy Assistant",
  PHARMACY_INTERN: "Pharmacy Intern",
  PHARMACY_STUDENT: "Pharmacy Student",
};

const STATUS_COLORS: Record<string, "warning" | "info" | "success" | "danger"> = {
  SUBMITTED: "warning",
  PENDING_REVIEW: "info",
  VERIFIED: "success",
  NEEDS_ATTENTION: "danger",
  REJECTED: "danger",
};

export function VerificationQueuePage() {
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-verification", page],
    queryFn: () => api<VerificationListResponse>(`/admin/verification?page=${page}&pageSize=20`),
  });

  const workers = data?.workers ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Registration verification</h1>
          <p className="mt-1 text-sm text-slate-500">
            Review and verify worker registrations. Approving credits the $5 signup bonus.
          </p>
        </div>
        {data && (
          <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-700">
            {data.total} pending
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Spinner /></div>
      ) : workers.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-slate-500">
            No registrations awaiting verification.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {workers.map((w) => {
            const docCount = w.credentials.length;
            const pendingDocs = w.credentials.filter((c) => c.status === "PENDING").length;

            return (
              <Link
                key={w.id}
                to={`/admin/verification/${w.id}`}
                className="block rounded-lg border border-slate-200 bg-white p-4 transition hover:border-brand-azure hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-semibold text-brand-navy">
                        {w.profile.fullName ?? w.profile.email}
                      </p>
                      <Badge
                        status={
                          STATUS_COLORS[w.registrationStatus] === "warning" ? "PENDING" :
                          STATUS_COLORS[w.registrationStatus] === "success" ? "APPROVED" :
                          STATUS_COLORS[w.registrationStatus] === "danger" ? "REJECTED" : "PENDING"
                        }
                      />
                    </div>
                    <p className="mt-0.5 text-sm text-slate-500">{w.profile.email}</p>
                    <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                      <span>{ROLE_LABELS[w.workerRole] ?? w.workerRole}</span>
                      {w.province && <span>{w.province}</span>}
                      <span>{docCount} doc{docCount !== 1 ? "s" : ""} ({pendingDocs} pending)</span>
                      {w.unansweredDeclarations.length > 0 && (
                        <span className="font-medium text-red-500">Unanswered legal questions</span>
                      )}
                      {w.declarationsToReview.length > 0 && (
                        <span className="font-medium text-amber-700">
                          {w.declarationsToReview.length} legal answer{w.declarationsToReview.length !== 1 ? "s" : ""} to review
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-xs text-slate-400">
                    <p>Submitted</p>
                    <p>{new Date(w.updatedAt).toLocaleDateString()}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm text-slate-600">
            Page {page} of {data.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= data.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
