import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Spinner } from "@shared/components/Spinner";
import { WORKER_ROLE_LABELS } from "@shared/lib/types";
import { formatRate, formatShiftWindow, type Shift, type ShiftStatus } from "../../lib/marketplace";
import { apiErrorText } from "../../lib/errors";
import { EmptyState, ErrorBanner, PageHeader } from "./ShiftBits";

const TABS: Array<{ value: ShiftStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "OPEN", label: "Open" },
  { value: "DRAFT", label: "Drafts" },
  { value: "FILLED", label: "Filled" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

const PAGE_SIZE = 20;

/** Status shown to the org: an OPEN shift whose start passed reads as "Expired" (ADR-017). */
export function shiftDisplayStatus(s: Shift): { status: string; label?: string } {
  if (s.status === "OPEN" && !s.assignable) return { status: "EXPIRED", label: "EXPIRED" };
  return { status: s.status };
}

export function OrgShiftsPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<ShiftStatus | "">("");
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ["org-shifts", status, page],
    queryFn: () =>
      api<{ shifts: Shift[]; total: number }>(
        `/orgs/me/shifts?page=${page}&pageSize=${PAGE_SIZE}${status ? `&status=${status}` : ""}`,
      ),
  });
  const shifts = query.data?.shifts ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shifts"
        subtitle="Post shifts, review applicants and follow each shift's history."
        actions={<Button onClick={() => navigate("/org/shifts/new")}>Post a shift</Button>}
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
        {TABS.map((t) => (
          <button
            key={t.value || "all"}
            role="tab"
            aria-selected={status === t.value}
            onClick={() => {
              setStatus(t.value);
              setPage(1);
            }}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              status === t.value ? "bg-brand-blue text-white" : "bg-white text-brand-navy hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {query.isError && <ErrorBanner message={apiErrorText(query.error)} />}

      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : shifts.length === 0 ? (
        <EmptyState>
          No shifts here yet.{" "}
          <Link to="/org/shifts/new" className="font-semibold text-brand-blue hover:underline">
            Post your first shift
          </Link>
          .
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <ul className="divide-y divide-slate-100">
            {shifts.map((s) => {
              const d = shiftDisplayStatus(s);
              return (
                <li key={s.id}>
                  <Link
                    to={`/org/shifts/${s.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-brand-navy">{s.title}</p>
                      <p className="text-sm text-slate-600">
                        {WORKER_ROLE_LABELS[s.roleRequired]} · {s.location.name} ·{" "}
                        {formatShiftWindow(s.startAt, s.endAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-brand-navy">{formatRate(s.hourlyRate)}</span>
                      <Badge status={d.status} label={d.label} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-sm text-slate-600">
            Page {page} of {pages}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
