import { z } from "zod";
import { optionalPostalCode } from "../../lib/validation.js";

const optionalTrimmed = (max: number) => z.string().trim().max(max).optional();

export const workerRoleEnum = z.enum([
  "PHARMACIST",
  "PHARMACY_TECHNICIAN",
  "PHARMACY_ASSISTANT",
  "PHARMACY_INTERN",
  "PHARMACY_STUDENT",
]);

export const updateWorkerProfileSchema = z.object({
  // Profile-level fields (name/phone live on Profile, not WorkerProfile).
  fullName: optionalTrimmed(200),
  phone: optionalTrimmed(40),
  // WorkerProfile fields.
  workerRole: workerRoleEnum.optional(),
  licenseNumber: optionalTrimmed(120),
  licensingBody: optionalTrimmed(200),
  licensingBodyProvince: optionalTrimmed(10),
  licenceExpiry: z.coerce.date().nullable().optional(),
  school: optionalTrimmed(200),
  program: optionalTrimmed(200),
  yearsExperience: z.number().int().min(0).max(80).nullable().optional(),
  monthsExperience: z.number().int().min(0).max(11).nullable().optional(),
  experiencePlaces: z.array(z.string().max(60)).max(20).optional(),
  workType: z.array(z.string().max(40)).max(10).optional(),
  skills: z.array(z.string().max(60)).max(50).optional(),
  knownSoftware: z.array(z.string().max(60)).max(50).optional(),
  languages: z.array(z.string().max(60)).max(30).optional(),
  languageOther: optionalTrimmed(200),
  availabilityDays: z.array(z.string().max(10)).max(7).optional(),
  availabilityTimes: z.array(z.string().max(20)).max(5).optional(),
  travelDistanceKm: z.number().int().min(0).max(500).nullable().optional(),
  province: optionalTrimmed(10),
  addressLine1: optionalTrimmed(200),
  city: optionalTrimmed(120),
  state: optionalTrimmed(120),
  postalCode: optionalPostalCode,
  country: optionalTrimmed(120),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  smsConsent: z.boolean().optional(),
  emailConsent: z.boolean().optional(),
  consentVersion: z.string().max(40).optional(),
  referralCode: optionalTrimmed(60),
});

// Multipart text fields arrive as strings; coerce dates and validate the type.
export const createCredentialSchema = z.object({
  type: z.enum([
    "LICENSE", "GOVERNMENT_ID", "CERTIFICATION", "INSURANCE", "OTHER",
    "ID_FRONT", "ID_BACK", "PROFILE_PHOTO", "ENROLMENT_PROOF",
  ]),
  issuedAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().optional(),
  /** "true": this file takes the place of the worker's earlier files of the same type. */
  replace: z.enum(["true", "false"]).optional().transform((v) => v === "true"),
});

export const credentialIdParams = z.object({ id: z.string().min(1) });

export type UpdateWorkerProfileInput = z.infer<typeof updateWorkerProfileSchema>;
