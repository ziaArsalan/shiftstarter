type ViewerRole = "admin" | "owner" | "manager" | "worker_self" | "worker_other";

interface WorkerData {
  [key: string]: unknown;
  licenseNumber?: string | null;
  licensingBody?: string | null;
  licenceExpiry?: Date | null;
  addressLine1?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  smsConsent?: boolean | null;
  emailConsent?: boolean | null;
  smsConsentAt?: Date | null;
  emailConsentAt?: Date | null;
  referralCode?: string | null;
  registrationStep?: number | null;
  registrationStatus?: string | null;
  legalDeclarations?: unknown[];
  credentials?: unknown[];
}

const ADMIN_ONLY_FIELDS = [
  "licenseNumber",
  "licensingBody",
  "licenceExpiry",
  "addressLine1",
  "postalCode",
  "latitude",
  "longitude",
  "smsConsent",
  "emailConsent",
  "smsConsentAt",
  "emailConsentAt",
  "smsConsentVersion",
  "emailConsentVersion",
  "referralCode",
  "registrationStep",
  "legalDeclarations",
  "credentials",
];

const AFTER_BOOKING_FIELDS = ["email", "phone"];

export function filterWorkerForViewer<T extends WorkerData>(
  worker: T,
  viewer: ViewerRole,
  hasBooking = false,
): Partial<T> {
  if (viewer === "admin" || viewer === "worker_self") {
    return { ...worker };
  }

  const filtered = { ...worker };

  for (const field of ADMIN_ONLY_FIELDS) {
    if (field in filtered) {
      (filtered as Record<string, unknown>)[field] = undefined;
    }
  }

  if (!hasBooking) {
    for (const field of AFTER_BOOKING_FIELDS) {
      if (field in filtered) {
        (filtered as Record<string, unknown>)[field] = undefined;
      }
    }
  }

  if (viewer === "worker_other") {
    (filtered as Record<string, unknown>).city = undefined;
    (filtered as Record<string, unknown>).registrationStatus = undefined;
  }

  if (viewer === "manager") {
    (filtered as Record<string, unknown>).registrationStatus =
      worker.registrationStatus === "VERIFIED" ? "VERIFIED" : "PENDING";
  }

  return filtered;
}

export function determineViewerRole(
  viewerUserId: string,
  viewerRole: string,
  targetProfileId?: string,
): ViewerRole {
  if (viewerRole === "SUPER_ADMIN") return "admin";
  if (targetProfileId && viewerUserId === targetProfileId) return "worker_self";
  if (viewerRole === "PHARMACY_OWNER") return "owner";
  if (viewerRole === "PHARMACY_MANAGER") return "manager";
  return "worker_other";
}
