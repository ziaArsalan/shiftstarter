import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Input, Select } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";

/**
 * Shift Rewards policy + accounts (ADR-015). Amounts are platform-wide (no
 * per-org override). Balances never expire — there is deliberately no expiry
 * setting. Adjustments post an ADJUST ledger line with a mandatory note.
 */

interface Policy {
  workerEarnCents: number;
  ownerEarnCents: number;
  workerMinRedeemCents: number;
  ownerMinRedeemCents: number;
  updatedAt: string;
}

interface Account {
  id: string;
  holderType: "WORKER" | "ORGANIZATION";
  holderName: string;
  balanceCents: number;
  updatedAt: string;
}

type PolicyField = "workerEarnCents" | "ownerEarnCents" | "workerMinRedeemCents" | "ownerMinRedeemCents";

const FIELDS: Array<{ key: PolicyField; label: string; hint: string }> = [
  { key: "workerEarnCents", label: "Worker reward per shift ($)", hint: "ADR-015 default $5.00" },
  { key: "ownerEarnCents", label: "Pharmacy reward per shift ($)", hint: "Credited to the organization; default $10.00" },
  { key: "workerMinRedeemCents", label: "Worker minimum to redeem ($)", hint: "Default $50.00" },
  { key: "ownerMinRedeemCents", label: "Pharmacy minimum to redeem ($)", hint: "Default $100.00" },
];

const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
const cents = (c: number) => money.format(c / 100);

/** "12.50" -> 1250; null when not a valid amount. Allows a leading minus when `signed`. */
function toCents(value: string, signed = false): number | null {
  const v = value.trim();
  const re = signed ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/;
  if (!re.test(v)) return null;
  return Math.round(Number(v) * 100);
}

function errText(err: unknown, fallback: string) {
  return err instanceof ApiError ? (err.details[0]?.message ?? err.message) : fallback;
}

export function RewardPolicyPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [form, setForm] = useState<Record<PolicyField, string>>({
    workerEarnCents: "",
    ownerEarnCents: "",
    workerMinRedeemCents: "",
    ownerMinRedeemCents: "",
  });
  const [policyError, setPolicyError] = useState("");

  const policyQuery = useQuery({
    queryKey: ["admin-reward-policy"],
    queryFn: () => api<{ policy: Policy | null }>("/admin/rewards/policy"),
  });
  const accountsQuery = useQuery({
    queryKey: ["admin-reward-accounts"],
    queryFn: () => api<{ accounts: Account[]; total: number }>("/admin/rewards/accounts?pageSize=100"),
  });

  useEffect(() => {
    const p = policyQuery.data?.policy;
    if (!p) return;
    setForm({
      workerEarnCents: (p.workerEarnCents / 100).toFixed(2),
      ownerEarnCents: (p.ownerEarnCents / 100).toFixed(2),
      workerMinRedeemCents: (p.workerMinRedeemCents / 100).toFixed(2),
      ownerMinRedeemCents: (p.ownerMinRedeemCents / 100).toFixed(2),
    });
  }, [policyQuery.data]);

  const savePolicy = useMutation({
    mutationFn: (body: Record<PolicyField, number>) => api("/admin/rewards/policy", { method: "PUT", body }),
    onSuccess: () => {
      setPolicyError("");
      notify("Reward policy saved. New amounts apply to shifts settled from now on.", "success");
      void queryClient.invalidateQueries({ queryKey: ["admin-reward-policy"] });
    },
    onError: (err) => setPolicyError(errText(err, "Save failed")),
  });

  function submitPolicy(e: React.FormEvent) {
    e.preventDefault();
    const body = {} as Record<PolicyField, number>;
    for (const f of FIELDS) {
      const c = toCents(form[f.key]);
      if (c === null) return setPolicyError(`${f.label}: enter an amount like 5.00`);
      body[f.key] = c;
    }
    savePolicy.mutate(body);
  }

  // ----- adjust -----
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [adjustError, setAdjustError] = useState("");

  const adjust = useMutation({
    mutationFn: (body: { accountId: string; amountCents: number; note: string }) =>
      api("/admin/rewards/adjust", { method: "POST", body }),
    onSuccess: () => {
      setAmount("");
      setNote("");
      setAdjustError("");
      notify("Adjustment posted. The holder was notified.", "success");
      void queryClient.invalidateQueries({ queryKey: ["admin-reward-accounts"] });
    },
    onError: (err) => setAdjustError(errText(err, "Adjustment failed")),
  });

  function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId) return setAdjustError("Choose an account");
    const c = toCents(amount, true);
    if (c === null || c === 0) return setAdjustError("Enter a non-zero amount, e.g. 5.00 or -5.00");
    if (!note.trim()) return setAdjustError("A note is required");
    adjust.mutate({ accountId, amountCents: c, note: note.trim() });
  }

  const accounts = accountsQuery.data?.accounts ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-navy">Shift Rewards</h1>
        <p className="text-sm text-slate-600">
          Rewards are earned only when a shift is completed and the pharmacy's payment is received. Balances never
          expire.
        </p>
      </div>

      <Card>
        <CardTitle>Policy</CardTitle>
        {policyQuery.isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : (
          <form onSubmit={submitPolicy} className="mt-3 space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <FormField key={f.key} label={f.label} htmlFor={f.key} hint={f.hint}>
                  <Input
                    id={f.key}
                    inputMode="decimal"
                    value={form[f.key]}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  />
                </FormField>
              ))}
            </div>
            {policyError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {policyError}
              </p>
            )}
            <div className="flex justify-end">
              <Button type="submit" loading={savePolicy.isPending}>
                Save policy
              </Button>
            </div>
          </form>
        )}
      </Card>

      <Card>
        <CardTitle>Adjust a balance</CardTitle>
        <form onSubmit={submitAdjust} className="mt-3 space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Account" htmlFor="account">
              <Select id="account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Choose…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.holderName} ({a.holderType === "WORKER" ? "worker" : "pharmacy"}) · {cents(a.balanceCents)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Amount ($)" htmlFor="amount" hint="Negative to deduct, e.g. -5.00">
              <Input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Note (shown to the holder)" htmlFor="adjNote">
            <Input id="adjNote" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </FormField>
          {adjustError && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {adjustError}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" loading={adjust.isPending}>
              Post adjustment
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardTitle>Accounts</CardTitle>
        {accountsQuery.isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : accounts.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No one has earned rewards yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {accounts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  {a.holderName}{" "}
                  <span className="text-xs text-slate-500">({a.holderType === "WORKER" ? "worker" : "pharmacy"})</span>
                </span>
                <span className={`font-semibold ${a.balanceCents < 0 ? "text-red-600" : "text-brand-navy"}`}>
                  {cents(a.balanceCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
