import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { api } from "./api";
import type { WorkerRole } from "./marketplace";

/** The worker's sign-up, shared with the web wizard (server/src/modules/registration). */

export const POSTAL_CODE_ERROR = "Enter a valid Canadian postal code, like M5V 3L9.";

/** Same rule as the server: a full code, or its first three characters. */
export function isPostalCode(value: string): boolean {
  return /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z](\d[A-Z]\d)?$/.test(value.toUpperCase().replace(/[\s-]+/g, ""));
}

export interface WorkerDocument {
  id: string;
  type: string;
  status: string;
  fileName: string;
  rejectionReason?: string | null;
}

export interface RegistrationWorker {
  workerRole: WorkerRole;
  province: string | null;
  licenseNumber: string | null;
  licensingBody: string | null;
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
  latitude: number | null;
  longitude: number | null;
  smsConsent: boolean;
  emailConsent: boolean;
  referralCode: string | null;
  fullName: string | null;
  phone: string | null;
  email: string;
  credentials?: WorkerDocument[];
  legalDeclarations?: Array<{ questionKey: string; answer: boolean }>;
}

export interface RegistrationProgress {
  currentStep: number;
  completedSteps: number[];
  percentComplete: number;
  registrationStatus: string;
  legalQuestions: Array<{ key: string; version: string; text: string }>;
  worker: RegistrationWorker;
}

export interface ConsentWording {
  version: string;
  smsTitle: string;
  smsIntro: string;
  sms: string;
  smsFrequency: string;
  emailTitle: string;
  email: string;
  sender: string;
}

export const getProgress = () => api<RegistrationProgress>("/registration/progress");

/** Roles with a college licence number, interns included. */
export const isLicensed = (role: WorkerRole) =>
  role === "PHARMACIST" || role === "PHARMACY_TECHNICIAN" || role === "PHARMACY_INTERN";

export const isUnderReview = (status?: string) => status === "SUBMITTED" || status === "PENDING_REVIEW";

/** The worker can still fill in or correct the sign-up. */
export const canEditRegistration = (status?: string) =>
  status === "STARTED" || status === "IN_PROGRESS" || status === "NEEDS_ATTENTION";

// --- Documents ---------------------------------------------------------------

export interface DocumentSlot {
  key: "ID_FRONT" | "ID_BACK" | "LICENSE" | "PROFILE_PHOTO";
  label: string;
  hint: string;
  required: boolean;
}

export function documentSlots(role: WorkerRole): DocumentSlot[] {
  return [
    { key: "ID_FRONT", label: "Government photo ID: front", hint: "Driver's licence, passport or provincial ID card", required: true },
    { key: "ID_BACK", label: "Government photo ID: back", hint: "Back side of the same document", required: true },
    // Students and assistants never see a licence slot.
    ...(isLicensed(role)
      ? [{ key: "LICENSE" as const, label: "Licence or college register", hint: "Licence copy or college-register screenshot", required: true }]
      : []),
    { key: "PROFILE_PHOTO", label: "Profile photo", hint: "A recent headshot (optional)", required: false },
  ];
}

/** Newest file per type; the server lists oldest first. */
export function documentsByType(docs: WorkerDocument[] = []): Record<string, WorkerDocument> {
  return Object.fromEntries(docs.map((d) => [d.type, d]));
}

export const isUsable = (d?: WorkerDocument) => Boolean(d) && d!.status !== "REJECTED";

export type DocumentSource = "camera" | "photos" | "files";

interface PickedFile {
  uri: string;
  name: string;
  type: string;
  size?: number;
}

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "application/pdf"];

/** Null when the worker closes the picker. */
export async function pickDocument(source: DocumentSource): Promise<PickedFile | null> {
  let file: PickedFile;
  if (source === "files") {
    const res = await DocumentPicker.getDocumentAsync({ type: ALLOWED });
    if (res.canceled) return null;
    const a = res.assets[0]!;
    file = { uri: a.uri, name: a.name, type: a.mimeType ?? "", size: a.size };
  } else {
    if (source === "camera") {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) throw new Error("Camera access is off. Turn it on in your phone's settings, or choose a photo instead.");
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: "images",
      quality: 0.8,
      // iPhone photos are often HEIC, which the server refuses: ask iOS for a JPEG.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
    const res =
      source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled) return null;
    const a = res.assets[0]!;
    const type = a.mimeType ?? "image/jpeg";
    file = { uri: a.uri, name: a.fileName ?? `photo.${type === "image/png" ? "png" : "jpg"}`, type, size: a.fileSize };
  }
  if (!ALLOWED.includes(file.type)) throw new Error(`${file.name} can't be used. Choose a JPG, PNG or PDF.`);
  if (file.size && file.size > MAX_BYTES) throw new Error(`${file.name} is too large. The limit is 10 MB.`);
  return file;
}

export async function uploadDocument(type: DocumentSlot["key"], file: PickedFile): Promise<void> {
  const form = new FormData();
  form.append("type", type);
  form.append("replace", "true"); // One file per type; other types are untouched.
  // React Native uploads a local file from this shape; the DOM typings don't know it.
  form.append("file", { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
  await api("/workers/me/credentials", { method: "POST", body: form });
}

/** "+14165550123" or typed digits -> "(416) 555-0123". */
export function formatPhone(v: string): string {
  let d = v.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1); // "+1 416…" pasted or auto-filled.
  d = d.slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
