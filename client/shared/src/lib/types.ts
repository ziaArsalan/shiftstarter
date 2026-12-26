export type PlatformRole = "USER" | "SUPER_ADMIN";
export type OrgRole = "OWNER" | "MANAGER";
export type MembershipStatus = "ACTIVE" | "INVITED" | "REMOVED";
export type UserStatus = "ACTIVE" | "SUSPENDED" | "PENDING";
export type VerificationStatus = "PENDING" | "APPROVED" | "REJECTED";
export type WorkerRole =
  | "PHARMACIST"
  | "PHARMACY_TECHNICIAN"
  | "PHARMACY_ASSISTANT"
  | "PHARMACY_INTERN"
  | "PHARMACY_STUDENT";
export type CredentialType =
  | "LICENSE"
  | "GOVERNMENT_ID"
  | "CERTIFICATION"
  | "INSURANCE"
  | "OTHER"
  | "ID_FRONT"
  | "ID_BACK"
  | "PROFILE_PHOTO"
  | "ENROLMENT_PROOF";

export type RegistrationStatus =
  | "STARTED"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "PENDING_REVIEW"
  | "VERIFIED"
  | "NEEDS_ATTENTION"
  | "REJECTED";

export const WORKER_ROLE_LABELS: Record<WorkerRole, string> = {
  PHARMACIST: "Pharmacist",
  PHARMACY_TECHNICIAN: "Pharmacy Technician",
  PHARMACY_ASSISTANT: "Pharmacy Assistant",
  PHARMACY_INTERN: "Pharmacy Intern",
  PHARMACY_STUDENT: "Pharmacy Student",
};

/** Roles with a college licence number (interns included). Same rule as the server's isLicensedRole. */
export function isLicensedRole(role: string): boolean {
  return role === "PHARMACIST" || role === "PHARMACY_TECHNICIAN" || role === "PHARMACY_INTERN";
}

export interface Profile {
  id: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  platformRole: PlatformRole;
  status: UserStatus;
  createdAt: string;
}

export interface PharmacyChain {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  logoAuthorized: boolean;
  website: string | null;
  category: string | null;
  provinces: string[];
  storeCount: number | null;
  createdAt?: string;
}

export interface Organization {
  id: string;
  type: string;
  name: string;
  chainId: string | null;
  /** Typed under "Other", waiting for an admin. */
  chainOther: string | null;
  description: string | null;
  contactPhone: string | null;
  website: string | null;
  status: UserStatus;
  chain?: PharmacyChain | null;
  _count?: { memberships: number; locations: number };
}

export interface OrgMembershipSummary {
  membershipId: string;
  role: OrgRole;
  status: MembershipStatus;
  organization: Organization;
}

export interface Capabilities {
  provisioned: boolean;
  isSuperAdmin: boolean;
  isWorker: boolean;
  isOrgOwner: boolean;
  isOrgManager: boolean;
}

export interface WorkerProfile {
  id: string;
  workerRole: WorkerRole;
  registrationStatus: RegistrationStatus;
  registrationStep: number;
  licenseNumber: string | null;
  licensingBody: string | null;
  licensingBodyProvince: string | null;
  licenceExpiry: string | null;
  school: string | null;
  program: string | null;
  yearsExperience: number | null;
  monthsExperience: number | null;
  experiencePlaces: string[];
  workType: string[];
  skills: string[];
  knownSoftware: string[];
  languages: string[];
  languageOther: string | null;
  availabilityDays: string[];
  availabilityTimes: string[];
  travelDistanceKm: number | null;
  province: string | null;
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
  fullName: string | null;
  phone: string | null;
  email: string;
}

export interface MeResponse {
  profile: Profile | null;
  worker: WorkerProfile | null;
  organizations: OrgMembershipSummary[];
  capabilities: Capabilities;
}

export interface Credential {
  id: string;
  type: CredentialType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: VerificationStatus;
  issuedAt: string | null;
  expiresAt: string | null;
  reviewedAt: string | null;
  notes: string | null;
  rejectionReason?: string | null;
  createdAt: string;
}

export interface OrgMember {
  id: string;
  role: OrgRole;
  status: MembershipStatus;
  invitedEmail: string | null;
  createdAt: string;
  profile: { id: string; email: string; fullName: string | null };
}

/** A pending invitation to join the organization (the person is not a member until they accept). */
export interface OrgInvitation {
  id: string;
  email: string;
  role: OrgRole;
  status: "PENDING" | "ACCEPTED" | "REVOKED";
  /** Past its expiry: the link no longer works until it is resent. */
  expired: boolean;
  expiresAt: string;
  /** Null when no email provider has accepted the message yet. */
  lastSentAt: string | null;
  createdAt: string;
  invitedBy: { fullName: string | null; email: string };
}

/** What really happened to an email the API tried to send. */
export type EmailDelivery =
  | { status: "sent"; provider: string; messageId?: string }
  | { status: "not_sent"; provider: string; reason: "not_configured" | "provider_error" };

export interface InvitationSendResult {
  invitation: OrgInvitation;
  delivery: EmailDelivery;
  /** Development servers only: the acceptance link, when the email could not be sent. */
  devAcceptUrl?: string;
}

/** Shown on the acceptance page before sign-in. */
export interface InvitationPreview {
  state: "PENDING" | "EXPIRED" | "ACCEPTED" | "REVOKED";
  email: string;
  role: OrgRole;
  expiresAt: string;
  organization: { id: string; name: string };
  invitedByName: string;
}

export interface AcceptInvitationResult {
  organization: { id: string; name: string };
  role: OrgRole;
}

export interface PharmacyLocation {
  id: string;
  name: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  chainId: string | null;
  chain?: PharmacyChain | null;
  latitude: number | null;
  longitude: number | null;
}

export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string | null;
  platformRole: PlatformRole;
  status: UserStatus;
  createdAt: string;
  workerRole: WorkerRole | null;
  orgCount: number;
}

export interface AdminOrgRow {
  id: string;
  name: string;
  type: string;
  status: UserStatus;
  createdAt: string;
  chain: { id: string; name: string; logoUrl: string | null } | null;
  chainOther: string | null;
  memberCount: number;
  locationCount: number;
}

export interface AdminCredentialRow extends Credential {
  reviewedBy: string | null;
  worker: { id: string; workerRole: WorkerRole; name: string | null; email: string };
}

export interface Paged<T> {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  users?: T[];
  orgs?: T[];
  credentials?: T[];
}
