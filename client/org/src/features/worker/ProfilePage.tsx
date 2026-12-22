import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card, CardTitle } from "@shared/components/Card";
import { Input } from "@shared/components/Input";
import { Spinner } from "@shared/components/Spinner";
import { useToast } from "@shared/components/Toast";
import { useAuth } from "@shared/features/auth/AuthContext";
import { WORKER_ROLE_LABELS, type WorkerProfile, type WorkerRole } from "@shared/lib/types";
import {
  PROVINCES,
  ROLES,
  SKILLS,
  SOFTWARE,
  LANGUAGES,
  EXPERIENCE_PLACES,
  WORK_TYPES,
  DAYS,
  TIME_SLOTS,
  TRAVEL_DISTANCES,
} from "../registration/constants";

function TapBubble({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
        selected
          ? "border-brand-blue bg-brand-blue text-white"
          : "border-gray-300 bg-white text-gray-700 hover:border-brand-blue/50"
      }`}
    >
      {label}
    </button>
  );
}

function BubbleSection({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string;
  options: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <TapBubble
            key={o.id}
            label={o.label}
            selected={selected.includes(o.id)}
            onClick={() => onToggle(o.id)}
          />
        ))}
      </div>
    </Card>
  );
}

function ReadOnlyRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <span className="text-sm text-gray-500">{label}</span>
      <span className="text-sm font-medium text-gray-900">{value}</span>
    </div>
  );
}

type Draft = {
  fullName: string;
  phone: string;
  province: string;
  addressLine1: string;
  city: string;
  postalCode: string;
  skills: string[];
  knownSoftware: string[];
  languages: string[];
  languageOther: string;
  experiencePlaces: string[];
  yearsExperience: string;
  monthsExperience: string;
  workType: string[];
  availabilityDays: string[];
  availabilityTimes: string[];
  travelDistanceKm: string;
  smsConsent: boolean;
  emailConsent: boolean;
};

function toDraft(p: WorkerProfile): Draft {
  return {
    fullName: p.fullName ?? "",
    phone: p.phone ?? "",
    province: p.province ?? "",
    addressLine1: p.addressLine1 ?? "",
    city: p.city ?? "",
    postalCode: p.postalCode ?? "",
    skills: p.skills ?? [],
    knownSoftware: p.knownSoftware ?? [],
    languages: p.languages ?? [],
    languageOther: (p as any).languageOther ?? "",
    experiencePlaces: p.experiencePlaces ?? [],
    yearsExperience: p.yearsExperience == null ? "" : String(p.yearsExperience),
    monthsExperience: (p as any).monthsExperience == null ? "" : String((p as any).monthsExperience),
    workType: p.workType ?? [],
    availabilityDays: p.availabilityDays ?? [],
    availabilityTimes: p.availabilityTimes ?? [],
    travelDistanceKm: (p as any).travelDistanceKm == null ? "" : String((p as any).travelDistanceKm),
    smsConsent: (p as any).smsConsent ?? false,
    emailConsent: (p as any).emailConsent ?? false,
  };
}

function toPayload(d: Draft) {
  const str = (s: string) => (s.trim() === "" ? undefined : s.trim());
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  return {
    fullName: str(d.fullName),
    phone: str(d.phone),
    province: str(d.province),
    addressLine1: str(d.addressLine1),
    city: str(d.city),
    postalCode: str(d.postalCode),
    skills: d.skills,
    knownSoftware: d.knownSoftware,
    languages: d.languages,
    languageOther: str(d.languageOther),
    experiencePlaces: d.experiencePlaces,
    yearsExperience: num(d.yearsExperience),
    monthsExperience: num(d.monthsExperience),
    workType: d.workType,
    availabilityDays: d.availabilityDays,
    availabilityTimes: d.availabilityTimes,
    travelDistanceKm: num(d.travelDistanceKm),
    smsConsent: d.smsConsent,
    emailConsent: d.emailConsent,
  };
}

export function WorkerProfilePage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { refreshMe } = useAuth();
  const [draft, setDraft] = useState<Draft | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["worker-profile"],
    queryFn: () => api<{ profile: WorkerProfile }>("/workers/me/profile"),
  });

  useEffect(() => {
    if (data?.profile && !draft) setDraft(toDraft(data.profile));
  }, [data, draft]);

  const mutation = useMutation({
    mutationFn: (payload: ReturnType<typeof toPayload>) =>
      api<{ profile: WorkerProfile }>("/workers/me/profile", { method: "PUT", body: payload }),
    onSuccess: async (res) => {
      queryClient.setQueryData(["worker-profile"], res);
      setDraft(toDraft(res.profile));
      notify("Profile saved", "success");
      await refreshMe();
    },
  });

  function toggle(key: keyof Draft, id: string) {
    if (!draft) return;
    const arr = draft[key] as string[];
    setDraft({
      ...draft,
      [key]: arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id],
    });
  }

  function set(key: keyof Draft, value: string | boolean) {
    if (!draft) return;
    setDraft({ ...draft, [key]: value });
  }

  async function handleSave() {
    if (!draft) return;
    try {
      await mutation.mutateAsync(toPayload(draft));
    } catch {
      notify("Failed to save profile", "error");
    }
  }

  if (isLoading || !draft) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }

  const profile = data!.profile;
  const roleName = WORKER_ROLE_LABELS[profile.workerRole] ?? profile.workerRole;
  const isLicensed = ["PHARMACIST", "PHARMACY_TECHNICIAN"].includes(profile.workerRole);

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-12">
      <h1 className="text-2xl font-bold text-brand-navy">Worker profile</h1>

      {/* Read-only identity section */}
      <Card>
        <CardTitle>Identity</CardTitle>
        <div className="mt-3 divide-y divide-gray-100">
          <ReadOnlyRow label="Role" value={roleName} />
          {isLicensed && <ReadOnlyRow label="Licence number" value={profile.licenseNumber} />}
          {isLicensed && <ReadOnlyRow label="Licensing body" value={(profile as any).licensingBody} />}
          {profile.workerRole === "PHARMACY_STUDENT" && (
            <>
              <ReadOnlyRow label="School" value={(profile as any).school} />
              <ReadOnlyRow label="Program" value={(profile as any).program} />
            </>
          )}
          <ReadOnlyRow
            label="Registration status"
            value={((profile as any).registrationStatus ?? "").replace(/_/g, " ").toLowerCase()}
          />
        </div>
        <p className="mt-2 text-xs text-gray-400">To change your role or licence, contact support.</p>
      </Card>

      {/* Editable text fields */}
      <Card>
        <CardTitle>Basics</CardTitle>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Full name</label>
            <Input value={draft.fullName} onChange={(e) => set("fullName", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Phone</label>
            <Input value={draft.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
        </div>
      </Card>

      {/* Province as bubbles */}
      <Card>
        <CardTitle>Province</CardTitle>
        <div className="mt-3 flex flex-wrap gap-2">
          {PROVINCES.map((p) => (
            <TapBubble
              key={p.id}
              label={p.label}
              selected={draft.province === p.id}
              onClick={() => set("province", p.id)}
            />
          ))}
        </div>
      </Card>

      {/* Location */}
      <Card>
        <CardTitle>Home area</CardTitle>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Address</label>
            <Input value={draft.addressLine1} onChange={(e) => set("addressLine1", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">City</label>
            <Input value={draft.city} onChange={(e) => set("city", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Postal code</label>
            <Input value={draft.postalCode} onChange={(e) => set("postalCode", e.target.value)} />
          </div>
        </div>
      </Card>

      {/* Bubble sections */}
      <BubbleSection title="Skills" options={SKILLS} selected={draft.skills} onToggle={(id) => toggle("skills", id)} />
      <BubbleSection title="Software" options={SOFTWARE} selected={draft.knownSoftware} onToggle={(id) => toggle("knownSoftware", id)} />
      <BubbleSection title="Languages" options={LANGUAGES} selected={draft.languages} onToggle={(id) => toggle("languages", id)} />
      {draft.languages.includes("other") && (
        <Card>
          <CardTitle>Other language</CardTitle>
          <div className="mt-3">
            <Input value={draft.languageOther} onChange={(e) => set("languageOther", e.target.value)} placeholder="Specify language" />
          </div>
        </Card>
      )}

      <BubbleSection title="Workplace experience" options={EXPERIENCE_PLACES} selected={draft.experiencePlaces} onToggle={(id) => toggle("experiencePlaces", id)} />

      <Card>
        <CardTitle>Years of experience</CardTitle>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Years</label>
            <Input type="number" min={0} max={80} value={draft.yearsExperience} onChange={(e) => set("yearsExperience", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Months</label>
            <Input type="number" min={0} max={11} value={draft.monthsExperience} onChange={(e) => set("monthsExperience", e.target.value)} />
          </div>
        </div>
      </Card>

      <BubbleSection title="Work type" options={WORK_TYPES} selected={draft.workType} onToggle={(id) => toggle("workType", id)} />

      {/* Availability */}
      <BubbleSection title="Availability — Days" options={DAYS} selected={draft.availabilityDays} onToggle={(id) => toggle("availabilityDays", id)} />
      <BubbleSection title="Availability — Times" options={TIME_SLOTS} selected={draft.availabilityTimes} onToggle={(id) => toggle("availabilityTimes", id)} />

      <Card>
        <CardTitle>Travel distance</CardTitle>
        <div className="mt-3 flex flex-wrap gap-2">
          {TRAVEL_DISTANCES.map((d) => (
            <TapBubble
              key={d.id}
              label={d.label}
              selected={draft.travelDistanceKm === d.id}
              onClick={() => set("travelDistanceKm", d.id)}
            />
          ))}
        </div>
      </Card>

      {/* CASL consent */}
      <Card>
        <CardTitle>Communication preferences</CardTitle>
        <div className="mt-3 space-y-3">
          <label className="flex cursor-pointer gap-3">
            <input
              type="checkbox"
              checked={draft.smsConsent}
              onChange={(e) => set("smsConsent", e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
            />
            <span className="text-sm text-gray-700">I consent to receive SMS messages from Shift Starter</span>
          </label>
          <label className="flex cursor-pointer gap-3">
            <input
              type="checkbox"
              checked={draft.emailConsent}
              onChange={(e) => set("emailConsent", e.target.checked)}
              className="mt-0.5 h-5 w-5 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
            />
            <span className="text-sm text-gray-700">I consent to receive email messages from Shift Starter</span>
          </label>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} loading={mutation.isPending}>
          Save profile
        </Button>
      </div>
    </div>
  );
}
