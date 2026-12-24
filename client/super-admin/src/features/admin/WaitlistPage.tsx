import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";
import { Select } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";

const ROLES = {
  PHARMACIST: "Pharmacist",
  PHARMACY_TECHNICIAN: "Pharmacy technician",
  PHARMACY_ASSISTANT: "Pharmacy assistant",
  PHARMACY_INTERN: "Pharmacy intern",
  PHARMACY_STUDENT: "Pharmacy student",
  PHARMACY_OWNER: "Pharmacy owner",
} as const;
type Role = keyof typeof ROLES;

interface Entry {
  id: string;
  name: string;
  email: string;
  role: Role;
  city: string | null;
  emailConsent: boolean;
  createdAt: string;
}

const PAGE_SIZE = 25;
const errText = (err: unknown) => (err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
const fetchPage = (role: string, page: number, pageSize: number) =>
  api<{ entries: Entry[]; total: number }>(
    `/admin/waitlist?page=${page}&pageSize=${pageSize}${role ? `&role=${role}` : ""}`,
  );

/** Names come from a public form, so stop a spreadsheet running one as a formula. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

async function downloadCsv(role: string) {
  const byId = new Map<string, Entry>();
  for (let page = 1; ; page++) {
    const { entries } = await fetchPage(role, page, 100);
    entries.forEach((e) => byId.set(e.id, e));
    if (entries.length < 100) break;
  }
  const rows = [...byId.values()].map((e) => [
    e.name,
    e.email,
    ROLES[e.role],
    e.city ?? "",
    e.emailConsent ? "Yes" : "No",
    e.createdAt,
  ]);
  const csv = [["Name", "Email", "Role", "City", "Agreed to marketing email", "Joined"], ...rows]
    .map((r) => r.map(cell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** /admin/waitlist: people who joined from the landing page. */
export function WaitlistPage() {
  const { notify } = useToast();
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin-waitlist", role, page],
    queryFn: () => fetchPage(role, page, PAGE_SIZE),
  });
  const download = useMutation({
    mutationFn: () => downloadCsv(role),
    onError: (err) => notify(errText(err), "error"),
  });
  const rows = query.data?.entries ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Waitlist</h1>
          <p className="text-sm text-slate-600">
            {query.data ? `${total} ${total === 1 ? "person" : "people"}. ` : ""}Send marketing email only to people
            who agreed to it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-52">
            <Select
              value={role}
              aria-label="Role filter"
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All roles</option>
              {Object.entries(ROLES).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          </div>
          <Button variant="secondary" loading={download.isPending} disabled={total === 0} onClick={() => download.mutate()}>
            Download CSV
          </Button>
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
          <p className="py-8 text-center text-sm text-slate-500">Nobody here yet.</p>
        </Card>
      ) : rows.length > 0 ? (
        <Card className="overflow-x-auto !p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 text-slate-600">
              <tr>
                {["Name", "Email", "Role", "City", "Marketing email", "Joined"].map((h) => (
                  <th key={h} className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className="max-w-[200px] break-words px-4 py-3 font-medium text-brand-navy">{e.name}</td>
                  <td className="max-w-[240px] break-words px-4 py-3">{e.email}</td>
                  <td className="px-4 py-3">{ROLES[e.role]}</td>
                  <td className="max-w-[160px] break-words px-4 py-3">{e.city ?? "—"}</td>
                  <td className="px-4 py-3">{e.emailConsent ? "Yes" : "No"}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {new Date(e.createdAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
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
    </div>
  );
}
