import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { applyApiError } from "@shared/lib/formErrors";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { FormField } from "@shared/components/FormField";
import { Input, Select, Textarea } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { useAuth } from "@shared/features/auth/AuthContext";
import type { PharmacyLocation, WorkerRole } from "@shared/lib/types";
import {
  centsToDollarsInput,
  dollarsToCents,
  fromLocalInput,
  ROLE_OPTIONS,
  toLocalInput,
  type Shift,
} from "../../lib/marketplace";
import { ErrorBanner, PageHeader } from "./ShiftBits";
import { SKILLS, SOFTWARE, LANGUAGES } from "../registration/constants";

type ShiftForm = {
  locationId: string;
  title: string;
  description: string;
  roleRequired: WorkerRole;
  startAt: string;
  endAt: string;
  hourlyRate: string;
  assistantOnSite: boolean;
  technicianOnSite: boolean;
  commute: string;
  accommodation: string;
  rewardBoost: string;
  requiredSkills: string[];
  requiredSoftware: string[];
  preferredLanguages: string[];
};

// Form field -> API field, so server validation details land on the right input.
const API_TO_FORM: Record<string, keyof ShiftForm> = {
  commuteReimbursementCents: "commute",
  accommodationReimbursementCents: "accommodation",
  rewardBoostCents: "rewardBoost",
};
const FIELDS: Array<keyof ShiftForm> = [
  "locationId",
  "title",
  "description",
  "roleRequired",
  "startAt",
  "endAt",
  "hourlyRate",
  "assistantOnSite",
  "technicianOnSite",
  "commute",
  "accommodation",
  "rewardBoost",
];

function toForm(s: Shift): ShiftForm {
  return {
    locationId: s.location.id,
    title: s.title,
    description: s.description ?? "",
    roleRequired: s.roleRequired,
    startAt: toLocalInput(s.startAt),
    endAt: toLocalInput(s.endAt),
    hourlyRate: String(s.hourlyRate),
    assistantOnSite: s.assistantOnSite,
    technicianOnSite: s.technicianOnSite,
    commute: centsToDollarsInput(s.commuteReimbursementCents),
    accommodation: centsToDollarsInput(s.accommodationReimbursementCents),
    rewardBoost: centsToDollarsInput(s.rewardBoostCents),
    requiredSkills: s.requiredSkills ?? [],
    requiredSoftware: s.requiredSoftware ?? [],
    preferredLanguages: s.preferredLanguages ?? [],
  };
}

const EMPTY: ShiftForm = {
  locationId: "",
  title: "",
  description: "",
  roleRequired: "PHARMACIST",
  startAt: "",
  endAt: "",
  hourlyRate: "",
  assistantOnSite: false,
  technicianOnSite: false,
  commute: "",
  accommodation: "",
  rewardBoost: "",
  requiredSkills: [],
  requiredSoftware: [],
  preferredLanguages: [],
};

/** Create (/org/shifts/new) or edit (/org/shifts/:id/edit) a shift. Boost: OWNER only. */
export function ShiftFormPage() {
  const { id } = useParams();
  const shiftQuery = useQuery({
    queryKey: ["org-shift", id],
    queryFn: () => api<{ shift: Shift }>(`/orgs/me/shifts/${id}`),
    enabled: Boolean(id),
  });

  if (id && shiftQuery.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (id && !shiftQuery.data) {
    return <ErrorBanner message="We couldn't load this shift." />;
  }
  const shift = shiftQuery.data?.shift ?? null;
  if (shift && shift.status !== "DRAFT" && shift.status !== "OPEN") {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorBanner
          message={
            shift.status === "FILLED"
              ? "This shift is booked. The booking holds the agreed terms — request a change on the booking instead."
              : "This shift can no longer be edited."
          }
        />
        <Link to={`/org/shifts/${shift.id}`} className="text-sm font-semibold text-brand-blue hover:underline">
          ← Back to the shift
        </Link>
      </div>
    );
  }
  return <ShiftEditor key={shift?.id ?? "new"} shift={shift} />;
}

function ShiftEditor({ shift }: { shift: Shift | null }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { activeOrganization } = useAuth();
  const isOwner = activeOrganization?.role === "OWNER";
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedSkills, setSelectedSkills] = useState<string[]>(shift?.requiredSkills ?? []);
  const [selectedSoftware, setSelectedSoftware] = useState<string[]>(shift?.requiredSoftware ?? []);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(shift?.preferredLanguages ?? []);

  const locations = useQuery({
    queryKey: ["org-locations"],
    queryFn: () => api<{ locations: PharmacyLocation[] }>("/orgs/me/locations"),
  });

  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<ShiftForm>({ defaultValues: shift ? toForm(shift) : EMPTY });

  function moneyField(name: "commute" | "accommodation" | "rewardBoost") {
    return register(name, {
      validate: (v) => dollarsToCents(v) !== null || "Enter an amount of $0 or more",
    });
  }

  async function submit(values: ShiftForm, publish: boolean) {
    setFormError(null);
    const startAt = fromLocalInput(values.startAt);
    const endAt = fromLocalInput(values.endAt);
    const full = {
      locationId: values.locationId,
      title: values.title.trim(),
      description: values.description.trim(),
      roleRequired: values.roleRequired,
      startAt,
      endAt,
      hourlyRate: Number(values.hourlyRate),
      assistantOnSite: values.assistantOnSite,
      technicianOnSite: values.technicianOnSite,
      commuteReimbursementCents: dollarsToCents(values.commute) ?? 0,
      accommodationReimbursementCents: dollarsToCents(values.accommodation) ?? 0,
      requiredSkills: selectedSkills,
      requiredSoftware: selectedSoftware,
      preferredLanguages: selectedLanguages,
      // Only an OWNER may send the boost (the API rejects it from a MANAGER).
      ...(isOwner ? { rewardBoostCents: dollarsToCents(values.rewardBoost) ?? 0 } : {}),
    };
    try {
      if (!shift) {
        const res = await api<{ shift: Shift }>("/orgs/me/shifts", {
          method: "POST",
          body: { ...full, description: full.description || undefined, publish },
        });
        queryClient.invalidateQueries({ queryKey: ["org-shifts"] });
        notify(publish ? "Shift posted" : "Draft saved", "success");
        navigate(`/org/shifts/${res.shift.id}`);
        return;
      }
      // Edit: send only what changed, so an untouched time is never "changed".
      const formToApi: Record<keyof ShiftForm, keyof typeof full | "rewardBoostCents"> = {
        locationId: "locationId",
        title: "title",
        description: "description",
        roleRequired: "roleRequired",
        startAt: "startAt",
        endAt: "endAt",
        hourlyRate: "hourlyRate",
        assistantOnSite: "assistantOnSite",
        technicianOnSite: "technicianOnSite",
        commute: "commuteReimbursementCents",
        accommodation: "accommodationReimbursementCents",
        rewardBoost: "rewardBoostCents",
        requiredSkills: "requiredSkills",
        requiredSoftware: "requiredSoftware",
        preferredLanguages: "preferredLanguages",
      };
      const body: Record<string, unknown> = {};
      for (const key of Object.keys(dirtyFields) as Array<keyof ShiftForm>) {
        const apiKey = formToApi[key];
        if (apiKey in full) body[apiKey] = (full as Record<string, unknown>)[apiKey];
      }
      if (Object.keys(body).length > 0) {
        await api(`/orgs/me/shifts/${shift.id}`, { method: "PUT", body });
      }
      if (publish && shift.status === "DRAFT") {
        await api(`/orgs/me/shifts/${shift.id}/publish`, { method: "POST" });
      }
      queryClient.invalidateQueries({ queryKey: ["org-shifts"] });
      queryClient.invalidateQueries({ queryKey: ["org-shift", shift.id] });
      notify(publish && shift.status === "DRAFT" ? "Shift published" : "Shift updated", "success");
      navigate(`/org/shifts/${shift.id}`);
    } catch (err) {
      const mapped = mapApiPaths(err);
      setFormError(applyApiError(mapped, setError, FIELDS));
    }
  }

  const locs = locations.data?.locations ?? [];
  const isOpen = shift?.status === "OPEN";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={shift ? "Edit shift" : "Post a shift"} />
      <Card>
        <CardTitle>Shift details</CardTitle>
        {isOpen && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            This shift is live. Changing the rate, times, on-site help or reimbursements closes any open change
            requests (their original terms would be out of date), and the applicants are notified.
          </p>
        )}
        {formError && <ErrorBanner message={formError} />}
        {!locations.isLoading && locs.length === 0 && (
          <p className="my-3 text-sm text-slate-600">
            Add a location first.{" "}
            <Link to="/org/locations" className="font-semibold text-brand-blue hover:underline">
              Manage locations →
            </Link>
          </p>
        )}
        <form className="mt-4 space-y-4" noValidate onSubmit={handleSubmit((v) => submit(v, false))}>
          <FormField label="Title" htmlFor="title" error={errors.title?.message}>
            <Input id="title" placeholder="e.g. Weekend pharmacist cover" {...register("title", { required: "Title is required" })} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Location" htmlFor="locationId" error={errors.locationId?.message}>
              <Select id="locationId" {...register("locationId", { required: "Choose a location" })}>
                <option value="">Choose…</option>
                {locs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} — {l.city}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Role needed" htmlFor="roleRequired" error={errors.roleRequired?.message}>
              <Select id="roleRequired" {...register("roleRequired")}>
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Start" htmlFor="startAt" error={errors.startAt?.message}>
              <Input id="startAt" type="datetime-local" {...register("startAt", { required: "Pick a start time" })} />
            </FormField>
            <FormField label="End" htmlFor="endAt" error={errors.endAt?.message}>
              <Input
                id="endAt"
                type="datetime-local"
                {...register("endAt", {
                  required: "Pick an end time",
                  validate: (v) => {
                    const s = fromLocalInput(getValues("startAt"));
                    const e = fromLocalInput(v);
                    return !s || !e || new Date(e) > new Date(s) || "End must be after start";
                  },
                })}
              />
            </FormField>
            <FormField label="Hourly rate ($)" htmlFor="hourlyRate" error={errors.hourlyRate?.message}>
              <Input
                id="hourlyRate"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                {...register("hourlyRate", {
                  required: "Enter a rate",
                  validate: (v) => Number(v) > 0 || "Enter a rate above $0",
                })}
              />
            </FormField>
            {isOwner ? (
              <FormField
                label="Reward boost ($, optional)"
                htmlFor="rewardBoost"
                error={errors.rewardBoost?.message}
                hint="Added to the worker's base reward and charged with the shift. Workers see the total before applying."
              >
                <Input id="rewardBoost" type="number" inputMode="decimal" min="0" step="1" placeholder="0" {...moneyField("rewardBoost")} />
              </FormField>
            ) : (
              <div className="hidden sm:block" />
            )}
            <FormField label="Commute reimbursement, round trip ($)" htmlFor="commute" error={errors.commute?.message}>
              <Input id="commute" type="number" inputMode="decimal" min="0" step="1" placeholder="0" {...moneyField("commute")} />
            </FormField>
            <FormField label="Accommodation reimbursement ($)" htmlFor="accommodation" error={errors.accommodation?.message}>
              <Input
                id="accommodation"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                placeholder="0"
                {...moneyField("accommodation")}
              />
            </FormField>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...register("assistantOnSite")} />
              Assistant on site
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...register("technicianOnSite")} />
              Technician on site
            </label>
          </div>
          <ChipPicker label="Required skills (optional)" items={SKILLS} selected={selectedSkills} onChange={setSelectedSkills} />
          <ChipPicker label="Required software (optional)" items={SOFTWARE} selected={selectedSoftware} onChange={setSelectedSoftware} />
          <ChipPicker label="Preferred languages (optional)" items={LANGUAGES} selected={selectedLanguages} onChange={setSelectedLanguages} />

          <FormField label="Description (optional)" htmlFor="description" error={errors.description?.message}>
            <Textarea id="description" rows={3} {...register("description")} />
          </FormField>

          <div className="flex flex-wrap justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => navigate(shift ? `/org/shifts/${shift.id}` : "/org/shifts")}>
              Cancel
            </Button>
            {(!shift || isDraft(shift)) && (
              <Button
                type="button"
                variant="secondary"
                loading={isSubmitting}
                onClick={handleSubmit((v) => submit(v, false))}
              >
                {shift ? "Save draft" : "Save as draft"}
              </Button>
            )}
            {(!shift || isDraft(shift)) ? (
              <Button type="button" loading={isSubmitting} onClick={handleSubmit((v) => submit(v, true))}>
                {shift ? "Save & publish" : "Post shift"}
              </Button>
            ) : (
              <Button type="submit" loading={isSubmitting}>
                Save changes
              </Button>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}

function isDraft(s: Shift) {
  return s.status === "DRAFT";
}

/** Rename API detail paths (e.g. commuteReimbursementCents) to this form's field names. */
function mapApiPaths(err: unknown): unknown {
  if (typeof err !== "object" || err === null || !("details" in err)) return err;
  const e = err as { details: Array<{ path: string; message: string }> };
  for (const d of e.details) {
    const head = d.path.split(".")[0] ?? "";
    if (API_TO_FORM[head]) d.path = API_TO_FORM[head];
  }
  return err;
}

function ChipPicker({ label, items, selected, onChange }: {
  label: string;
  items: readonly { id: string; label: string }[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = search
    ? items.filter((i) => i.label.toLowerCase().includes(search.toLowerCase()))
    : items;
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);

  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      {items.length > 10 && (
        <input
          type="text"
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mb-2 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        />
      )}
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2">
        {filtered.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => toggle(item.id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              selected.includes(item.id)
                ? "border-brand-blue bg-brand-blue text-white"
                : "border-slate-300 bg-white text-slate-700 hover:border-brand-blue"
            }`}
          >
            {item.label}
          </button>
        ))}
        {filtered.length === 0 && <span className="text-xs text-slate-400">No matches</span>}
      </div>
      {selected.length > 0 && (
        <p className="mt-1 text-xs text-slate-500">{selected.length} selected</p>
      )}
    </div>
  );
}
