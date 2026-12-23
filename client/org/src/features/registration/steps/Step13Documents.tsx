import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { StepLayout } from "../StepLayout";
import { api, ApiError } from "@shared/lib/api";
import type { WorkerRole } from "@shared/lib/types";

interface UploadedDoc {
  id: string;
  fileName: string;
  status?: string;
  rejectionReason?: string | null;
}

/** A rejected file has to be uploaded again. */
const usable = (doc: UploadedDoc | null | undefined) => !!doc && doc.status !== "REJECTED";

interface Props {
  role: WorkerRole;
  existingDocs: Record<string, UploadedDoc | null>;
  percentComplete: number;
  onBack: () => void;
  onComplete: () => void;
}

type SlotKey = "ID_FRONT" | "ID_BACK" | "LICENSE" | "PROFILE_PHOTO";

interface Slot {
  key: SlotKey;
  label: string;
  hint: string;
  required: boolean;
  licensedOnly: boolean;
}

const SLOTS: Slot[] = [
  { key: "ID_FRONT", label: "Government photo ID — Front", hint: "Driver's licence, passport, or provincial ID card", required: true, licensedOnly: false },
  { key: "ID_BACK", label: "Government photo ID — Back", hint: "Back side of the same document", required: true, licensedOnly: false },
  { key: "LICENSE", label: "Licence / college register", hint: "Licence copy or college-register screenshot", required: true, licensedOnly: true },
  { key: "PROFILE_PHOTO", label: "Profile photo", hint: "A recent headshot (optional)", required: false, licensedOnly: false },
];

const LICENSED_ROLES: WorkerRole[] = ["PHARMACIST", "PHARMACY_TECHNICIAN"];

export function Step13Documents({ role, existingDocs, percentComplete, onBack, onComplete }: Props) {
  const isLicensed = LICENSED_ROLES.includes(role);
  const visibleSlots = SLOTS.filter((s) => !s.licensedOnly || isLicensed);

  const [uploaded, setUploaded] = useState<Record<string, UploadedDoc | null>>(existingDocs);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMissing, setShowMissing] = useState(false);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const qc = useQueryClient();

  const uploadMutation = useMutation({
    mutationFn: async ({ slotKey, file }: { slotKey: string; file: File }) => {
      const form = new FormData();
      form.append("type", slotKey);
      form.append("replace", "true"); // One file per card; other cards are untouched.
      form.append("file", file);
      return api<{ credential: { id: string; fileName: string } }>("/workers/me/credentials", {
        method: "POST",
        body: form,
        formData: true,
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registration-progress"] }),
  });

  async function handleFileSelect(slotKey: string, file: File) {
    setError(null);
    setShowMissing(false);

    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      setError(`${file.name} is too large. Maximum 10 MB.`);
      return;
    }

    const allowed = ["image/jpeg", "image/png", "application/pdf"];
    if (!allowed.includes(file.type)) {
      setError(`${file.name} is not a supported format. Use JPG, PNG, or PDF.`);
      return;
    }

    setUploading(slotKey);
    try {
      const res = await uploadMutation.mutateAsync({ slotKey, file });
      setUploaded((prev) => ({ ...prev, [slotKey]: res.credential }));
      if (fileRefs.current[slotKey]) fileRefs.current[slotKey]!.value = "";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to upload ${file.name}. Please try again.`);
    } finally {
      setUploading(null);
    }
  }

  const requiredSlots = visibleSlots.filter((s) => s.required);
  const allRequiredUploaded = requiredSlots.every((s) => usable(uploaded[s.key]));
  const missingSlots = requiredSlots.filter((s) => !usable(uploaded[s.key]));

  function handleContinue() {
    if (!allRequiredUploaded) {
      setShowMissing(true);
      setError(`Please upload: ${missingSlots.map((s) => s.label).join(", ")}`);
      return;
    }
    onComplete();
  }

  return (
    <StepLayout
      step={13}
      totalSteps={13}
      percentComplete={percentComplete}
      title="Upload documents"
      subtitle="These are reviewed by Shift Starter admins only — never shown to employers."
      onBack={onBack}
      onContinue={handleContinue}
      continueDisabled={false}
    >
      <div className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
        )}

        {visibleSlots.map((slot) => {
          const doc = uploaded[slot.key];
          const done = usable(doc) ? doc : null;
          const isUploading = uploading === slot.key;
          const isMissing = showMissing && slot.required && !done;

          return (
            <div
              key={slot.key}
              className={`rounded-lg border bg-white p-4 ${isMissing ? "border-red-300 bg-red-50/30" : "border-gray-200"}`}
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900">
                  {slot.label}
                  {slot.required && <span className="ml-1 text-red-500">*</span>}
                </span>
                {done && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600">
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                    Uploaded
                  </span>
                )}
                {isUploading && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600">
                    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Uploading…
                  </span>
                )}
              </div>
              <p className="mb-3 text-xs text-gray-500">{slot.hint}</p>
              {doc?.status === "REJECTED" && (
                <p className="mb-3 text-xs font-medium text-red-600">
                  Not accepted: {doc.rejectionReason ?? "please upload it again"}
                </p>
              )}

              {done ? (
                <div className="flex items-center justify-between rounded-md bg-green-50 px-3 py-2">
                  <span className="truncate text-sm text-gray-700">{done.fileName}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUploaded((prev) => ({ ...prev, [slot.key]: null }));
                      setShowMissing(false);
                    }}
                    className="ml-2 text-xs text-red-500 hover:text-red-700"
                  >
                    Replace
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    ref={(el) => { fileRefs.current[slot.key] = el; }}
                    type="file"
                    accept="image/jpeg,image/png,.pdf"
                    aria-label={slot.label}
                    disabled={isUploading}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileSelect(slot.key, file);
                    }}
                    className="block w-full text-sm text-gray-500 file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-brand-blue file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-blue/90 disabled:opacity-50"
                  />
                  {isMissing && (
                    <p className="mt-1 text-xs text-red-500">Required — please upload this document</p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <p className="text-xs text-gray-400">
          Accepted formats: JPG, PNG, PDF. Maximum 10 MB per file.
          Only our verification team can see your documents.
        </p>
      </div>
    </StepLayout>
  );
}
