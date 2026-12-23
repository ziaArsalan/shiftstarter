import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Select } from "@shared/components/Input";
import { useToast } from "@shared/components/Toast";
import type { PharmacyChain } from "@shared/lib/types";

interface ChainRequest {
  organizationId: string;
  organizationName: string;
  typedName: string;
}

type Resolution = { action: "ADD" } | { action: "LINK"; chainId: string } | { action: "DISMISS" };

/** Chain names pharmacies typed under "Other". Hidden when there are none. */
export function ChainRequests({ chains }: { chains: PharmacyChain[] }) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [linkTo, setLinkTo] = useState<Record<string, string>>({});

  const { data } = useQuery({
    queryKey: ["chain-requests"],
    queryFn: () => api<{ requests: ChainRequest[] }>("/admin/chains/requests"),
  });

  const resolve = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Resolution }) =>
      api(`/admin/chains/requests/${id}`, { method: "POST", body }),
    onSuccess: () => notify("Chain name reviewed", "success"),
    onError: (err) => notify(err instanceof ApiError ? err.message : "Could not save the review", "error"),
    onSettled: () => {
      for (const key of ["chain-requests", "chains", "admin-orgs"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const requests = data?.requests ?? [];
  if (requests.length === 0) return null;

  return (
    <Card>
      <CardTitle>Names to review</CardTitle>
      <p className="text-sm text-slate-600">
        These pharmacies couldn&apos;t find their chain and typed a name. Until you review it, workers don&apos;t see it.
      </p>
      <ul className="mt-2 divide-y divide-slate-200">
        {requests.map((r) => {
          const busy = resolve.isPending && resolve.variables.id === r.organizationId;
          const chainId = linkTo[r.organizationId] ?? "";
          const send = (body: Resolution) => resolve.mutate({ id: r.organizationId, body });
          return (
            <li key={r.organizationId} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium text-brand-navy">{r.typedName}</p>
                <p className="text-xs text-slate-500">{r.organizationName}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button disabled={busy} onClick={() => send({ action: "ADD" })}>
                  Add as a new chain
                </Button>
                <Select
                  aria-label={`Existing chain for ${r.typedName}`}
                  className="!w-52"
                  value={chainId}
                  onChange={(e) => setLinkTo((cur) => ({ ...cur, [r.organizationId]: e.target.value }))}
                >
                  <option value="">Same as existing…</option>
                  {chains.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="secondary"
                  disabled={busy || !chainId}
                  onClick={() => send({ action: "LINK", chainId })}
                >
                  Link
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => send({ action: "DISMISS" })}>
                  Not a chain
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
