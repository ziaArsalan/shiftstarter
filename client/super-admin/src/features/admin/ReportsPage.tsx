import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Badge } from "@shared/components/Badge";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Select, Textarea } from "@shared/components/Input";
import { Modal } from "@shared/components/Modal";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";

type Status = "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "REJECTED";
type Filter = "OPEN" | "CLOSED" | "ALL";

interface Report {
  id: string;
  reasonLabel: string;
  description: string | null;
  status: Status;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  shiftDate: string;
  shiftTitle: string;
  storeName: string;
  workerName: string;
  workerEmail: string;
}

const LABELS: Record<Status, string> = { OPEN: "New", UNDER_REVIEW: "In review", RESOLVED: "Resolved", REJECTED: "No change" };
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" });
const errText = (err: unknown) =>
  err instanceof ApiError ? (err.details[0]?.message ?? err.message) : "Something went wrong. Please try again.";
const PAGE_SIZE = 25;

/** /admin/reports: problems workers reported about a shift. Answering changes no money by itself. */
export function ReportsPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [page, setPage] = useState(1);
  const [answering, setAnswering] = useState<Report | null>(null);
  const [outcome, setOutcome] = useState<"RESOLVED" | "REJECTED">("RESOLVED");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");

  const query = useQuery({
    queryKey: ["admin-reports", filter, page],
    queryFn: () => api<{ disputes: Report[]; total: number }>(`/admin/disputes?filter=${filter}&page=${page}&pageSize=${PAGE_SIZE}`),
  });
  const update = useMutation({
    mutationFn: (v: { id: string; status: Status; note?: string }) =>
      api(`/admin/disputes/${v.id}`, { method: "PATCH", body: { status: v.status, note: v.note } }),
    onSuccess: () => {
      notify("Saved. The worker was notified.", "success");
      setAnswering(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-reports"] });
    },
    onError: (err, v) => (v.status === "UNDER_REVIEW" ? notify(errText(err), "error") : setFormError(errText(err))),
  });

  const rows = query.data?.disputes ?? [];
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Problem reports</h1>
          <p className="text-sm text-slate-600">
            Sent by workers about a shift. To move money or rewards, use Payments or Rewards, then answer here.
          </p>
        </div>
        <div className="w-44">
          <Select
            value={filter}
            aria-label="Report filter"
            onChange={(e) => {
              setFilter(e.target.value as Filter);
              setPage(1);
            }}
          >
            <option value="OPEN">Waiting</option>
            <option value="CLOSED">Answered</option>
            <option value="ALL">All reports</option>
          </Select>
        </div>
      </div>

      {query.isError && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {errText(query.error)}
        </p>
      )}
      {query.isLoading ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : rows.length === 0 && !query.isError ? (
        <Card>
          <p className="py-8 text-center text-sm text-slate-500">No reports to show.</p>
        </Card>
      ) : (
        rows.map((r) => (
          <Card key={r.id} className="!p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-brand-navy">{r.reasonLabel}</p>
                <p className="break-words text-sm text-slate-600">
                  {r.workerName} ({r.workerEmail})
                </p>
                <p className="text-sm text-slate-600">
                  {r.storeName} · {r.shiftTitle}, {new Date(r.shiftDate).toLocaleDateString("en-CA")}
                </p>
                <p className="text-xs text-slate-500">Reported {when(r.createdAt)}</p>
              </div>
              <Badge status={r.status} label={LABELS[r.status]} />
            </div>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-800">{r.description}</p>
            {r.resolutionNote && (
              <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-surface-muted p-3 text-sm text-slate-800">
                Answered {r.resolvedAt ? when(r.resolvedAt) : ""}: {r.resolutionNote}
              </p>
            )}
            {(r.status === "OPEN" || r.status === "UNDER_REVIEW") && (
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                {r.status === "OPEN" && (
                  <Button
                    variant="secondary"
                    disabled={update.isPending}
                    onClick={() => update.mutate({ id: r.id, status: "UNDER_REVIEW" })}
                  >
                    Start review
                  </Button>
                )}
                <Button
                  onClick={() => {
                    setOutcome("RESOLVED");
                    setNote("");
                    setFormError("");
                    setAnswering(r);
                  }}
                >
                  Answer
                </Button>
              </div>
            )}
          </Card>
        ))
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="text-sm text-slate-600">
            Page {page} of {pages}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}

      {answering && (
        <Modal
          title={`Answer ${answering.workerName}`}
          onClose={() => setAnswering(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAnswering(null)}>
                Back
              </Button>
              <Button
                loading={update.isPending}
                onClick={() =>
                  note.trim().length < 3
                    ? setFormError("Tell the worker what you found")
                    : update.mutate({ id: answering.id, status: outcome, note: note.trim() })
                }
              >
                Send answer
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <FormField label="Outcome" htmlFor="report-outcome">
              <Select id="report-outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
                <option value="RESOLVED">Resolved</option>
                <option value="REJECTED">No change needed</option>
              </Select>
            </FormField>
            <FormField label="What you found (the worker sees this)" htmlFor="report-note">
              <Textarea id="report-note" rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            {formError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {formError}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
