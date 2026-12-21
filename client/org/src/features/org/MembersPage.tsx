import { useState } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Badge } from "@shared/components/Badge";
import { FormField } from "@shared/components/FormField";
import { Input, Select } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { useAuth } from "@shared/features/auth/AuthContext";
import type { InvitationSendResult, OrgInvitation, OrgMember, OrgRole } from "@shared/lib/types";
import { formatDateTime } from "../../lib/marketplace";

type InviteForm = { email: string; role: OrgRole };

/** What happened to the last invitation email, shown until the next action. */
interface SendOutcome {
  email: string;
  sent: boolean;
  reason?: "not_configured" | "provider_error";
  devAcceptUrl?: string;
}

function outcomeOf(result: InvitationSendResult): SendOutcome {
  return {
    email: result.invitation.email,
    sent: result.delivery.status === "sent",
    reason: result.delivery.status === "not_sent" ? result.delivery.reason : undefined,
    devAcceptUrl: result.devAcceptUrl,
  };
}

function SendOutcomeBanner({ outcome }: { outcome: SendOutcome }) {
  if (outcome.sent) {
    return (
      <div
        role="status"
        className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"
      >
        Invitation emailed to <span className="font-semibold break-all">{outcome.email}</span>. They join once
        they accept it.
      </div>
    );
  }
  return (
    <div role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
      <p className="font-semibold">
        The invitation for <span className="break-all">{outcome.email}</span> was saved, but the email was not
        sent.
      </p>
      <p className="mt-1">
        {outcome.reason === "not_configured"
          ? "Email delivery isn't set up on this server yet."
          : "The email service rejected the message or couldn't be reached."}{" "}
        Use Resend in the pending list to try again.
      </p>
      {outcome.devAcceptUrl && (
        <p className="mt-2 break-all">
          Development only, acceptance link:{" "}
          <a href={outcome.devAcceptUrl} className="font-semibold text-brand-blue underline">
            {outcome.devAcceptUrl}
          </a>
        </p>
      )}
    </div>
  );
}

export function MembersPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { me } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<SendOutcome | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["org-members"],
    queryFn: () => api<{ members: OrgMember[] }>("/orgs/me/members"),
  });
  const invitationsQuery = useQuery({
    queryKey: ["org-invitations"],
    queryFn: () => api<{ invitations: OrgInvitation[] }>("/orgs/me/invitations"),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InviteForm>({ defaultValues: { role: "MANAGER" } });

  function afterSend(result: InvitationSendResult) {
    void queryClient.invalidateQueries({ queryKey: ["org-invitations"] });
    const next = outcomeOf(result);
    setOutcome(next);
    notify(next.sent ? "Invitation sent" : "Invitation saved, but the email was not sent", next.sent ? "success" : "error");
  }

  const inviteMutation = useMutation({
    mutationFn: (body: InviteForm) =>
      api<InvitationSendResult>("/orgs/me/invitations", { method: "POST", body }),
    onSuccess: (result) => {
      afterSend(result);
      reset({ email: "", role: "MANAGER" });
    },
  });

  const resendMutation = useMutation({
    mutationFn: (id: string) =>
      api<InvitationSendResult>(`/orgs/me/invitations/${id}/resend`, { method: "POST" }),
    onSuccess: afterSend,
    onError: (err) => notify(err instanceof ApiError ? err.message : "Resend failed", "error"),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => api(`/orgs/me/invitations/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["org-invitations"] });
      setOutcome(null);
      notify("Invitation cancelled", "info");
    },
    onError: (err) => notify(err instanceof ApiError ? err.message : "Cancel failed", "error"),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => api(`/orgs/me/members/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-members"] });
      notify("Member removed", "info");
    },
    onError: (err) => notify(err instanceof ApiError ? err.message : "Remove failed", "error"),
  });

  async function onInvite(values: InviteForm) {
    setFormError(null);
    setOutcome(null);
    try {
      await inviteMutation.mutateAsync(values);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Unable to send the invitation.");
    }
  }

  const members = data?.members ?? [];
  const invitations = invitationsQuery.data?.invitations ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-brand-navy">Team members</h1>

      <Card>
        <CardTitle>Invite a member</CardTitle>
        <p className="mb-4 text-sm text-slate-600">
          We&apos;ll email them a link to join. They can accept with an existing ShiftStarter account or
          create one, and become a member only once they accept. Owners manage everything; managers
          manage locations and shifts.
        </p>
        {formError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
          >
            {formError}
          </div>
        )}
        {outcome && <SendOutcomeBanner outcome={outcome} />}
        <form
          onSubmit={handleSubmit(onInvite)}
          className="grid gap-4 sm:grid-cols-[2fr_1fr_auto] sm:items-end"
          noValidate
        >
          <FormField label="Email" htmlFor="inviteEmail" error={errors.email?.message}>
            <Input
              id="inviteEmail"
              type="email"
              {...register("email", { required: "Email is required" })}
            />
          </FormField>
          <FormField label="Role" htmlFor="inviteRole">
            <Select id="inviteRole" {...register("role")}>
              <option value="MANAGER">Manager</option>
              <option value="OWNER">Owner</option>
            </Select>
          </FormField>
          <Button type="submit" loading={isSubmitting || inviteMutation.isPending}>
            Send invite
          </Button>
        </form>
      </Card>

      <Card>
        <CardTitle>Pending invitations</CardTitle>
        {invitationsQuery.isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : invitationsQuery.isError ? (
          <p className="py-6 text-center text-sm text-red-600">Couldn&apos;t load invitations.</p>
        ) : invitations.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No pending invitations.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="break-all font-medium text-brand-navy">{inv.email}</p>
                  <p className="text-xs text-slate-500">
                    {inv.expired
                      ? `Expired ${formatDateTime(inv.expiresAt)}`
                      : `Expires ${formatDateTime(inv.expiresAt)}`}
                    {" · "}
                    {inv.lastSentAt ? `Emailed ${formatDateTime(inv.lastSentAt)}` : "Email not sent"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge status={inv.role} />
                  <Badge status={inv.expired ? "EXPIRED" : "PENDING"} />
                  <Button
                    variant="secondary"
                    onClick={() => resendMutation.mutate(inv.id)}
                    loading={resendMutation.isPending && resendMutation.variables === inv.id}
                  >
                    Resend
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => revokeMutation.mutate(inv.id)}
                    loading={revokeMutation.isPending && revokeMutation.variables === inv.id}
                  >
                    Cancel
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle>Members</CardTitle>
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : members.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No members yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-200">
            {members.map((m) => {
              const isSelf = m.profile.id === me?.profile?.id;
              return (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-brand-navy">
                      {m.profile.fullName ?? m.profile.email}
                    </p>
                    <p className="text-xs text-slate-500">{m.profile.email}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge status={m.role} />
                    {isSelf ? (
                      <span className="text-xs text-slate-400">You</span>
                    ) : (
                      <Button
                        variant="danger"
                        onClick={() => removeMutation.mutate(m.id)}
                        loading={removeMutation.isPending && removeMutation.variables === m.id}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
