import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/lib/api";
import type { WorkerRole } from "@shared/lib/types";

export interface LegalQuestion {
  key: string;
  version: string;
  text: string;
}

interface ProgressResponse {
  currentStep: number;
  completedSteps: number[];
  percentComplete: number;
  registrationStatus: string;
  /** The questions for the worker's role. The server owns the wording. */
  legalQuestions: LegalQuestion[];
  worker: {
    id: string;
    workerRole: WorkerRole;
    province: string | null;
    licenseNumber: string | null;
    licensingBody: string | null;
    licensingBodyProvince: string | null;
    school: string | null;
    program: string | null;
    graduationYear: number | null;
    skills: string[];
    knownSoftware: string[];
    languages: string[];
    languageOther: string | null;
    experiencePlaces: string[];
    yearsExperience: number | null;
    monthsExperience: number | null;
    workType: string[];
    availabilityDays: string[];
    availabilityTimes: string[];
    travelDistanceKm: number | null;
    addressLine1: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    smsConsent: boolean;
    emailConsent: boolean;
    referralCode: string | null;
    registrationStep: number;
    registrationStatus: string;
    fullName: string | null;
    phone: string | null;
    email: string;
    credentials?: Array<{
      id: string;
      type: string;
      status: string;
      fileName: string;
      rejectionReason?: string | null;
    }>;
    legalDeclarations?: Array<{ questionKey: string; answer: boolean }>;
  };
}

export function useRegistrationProgress() {
  return useQuery({
    queryKey: ["registration-progress"],
    queryFn: () => api<ProgressResponse>("/registration/progress"),
  });
}

export function useSendOtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (email: string) =>
      api<{ sent: boolean; devCode?: string }>("/registration/otp/send", {
        method: "POST",
        body: { email },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registration-progress"] }),
  });
}

export function useVerifyOtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      api<{ verified: boolean }>("/registration/otp/verify", {
        method: "POST",
        body: { code },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registration-progress"] }),
  });
}

export function useSaveStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ step, data }: { step: number; data: Record<string, unknown> }) =>
      api<{ saved: boolean }>(`/registration/step/${step}`, {
        method: "PATCH",
        body: data,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registration-progress"] }),
  });
}

export function useSkipStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (step: number) =>
      api<{ saved: boolean }>(`/registration/step/${step}`, {
        method: "PATCH",
        body: {},
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registration-progress"] }),
  });
}

export function useSaveDeclarations() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (declarations: Array<{ questionKey: string; questionVersion: string; answer: boolean }>) =>
      api<{ saved: boolean }>("/registration/declarations", {
        method: "POST",
        body: { declarations },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registration-progress"] }),
  });
}

export function useSubmitRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fullName?: string) =>
      api<{ submitted: boolean }>("/registration/submit", {
        method: "POST",
        body: { fullName },
      }),
    // Not returned: "submitted" shows straight away and the reload finishes behind it.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["registration-progress"] });
    },
  });
}
