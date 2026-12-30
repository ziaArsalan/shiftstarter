import { z } from "zod";
import { optionalPostalCode, optionalText } from "../../lib/validation.js";

export const sendOtpSchema = z.object({
  email: z.string().email().max(320),
});

export const verifyOtpSchema = z.object({
  code: z.string().length(6).regex(/^\d{6}$/, "Code must be 6 digits"),
});

export const stepParamsSchema = z.object({
  step: z.coerce.number().int().min(1).max(14),
});

const workerRoleEnum = z.enum([
  "PHARMACIST",
  "PHARMACY_TECHNICIAN",
  "PHARMACY_ASSISTANT",
  "PHARMACY_INTERN",
  "PHARMACY_STUDENT",
]);

export const saveStepSchema = z.object({
  province: z.string().max(10).optional(),
  workerRole: workerRoleEnum.optional(),
  referralCode: z.string().max(60).optional(),

  // Licence (step 5, Pharmacist/Technician only)
  licenseNumber: z.string().max(120).optional(),
  licensingBody: z.string().max(200).optional(),
  licensingBodyProvince: z.string().max(10).optional(),
  licenceExpiry: z.coerce.date().nullable().optional(),

  // Student (step 5, Student only)
  school: z.string().max(200).optional(),
  program: z.string().max(200).optional(),
  graduationYear: z.number().int().min(2000).max(2100).nullable().optional(),

  // Location (step 6)
  addressLine1: z.string().max(200).optional(),
  city: z.string().max(120).optional(),
  state: z.string().max(120).optional(),
  postalCode: optionalPostalCode,
  country: z.string().max(120).optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),

  // Skills (step 7)
  skills: z.array(z.string().max(60)).max(50).optional(),

  // Software (step 8)
  knownSoftware: z.array(z.string().max(60)).max(50).optional(),

  // Languages (step 9)
  languages: z.array(z.string().max(60)).max(30).optional(),
  languageOther: z.string().max(200).optional(),

  // Experience (step 10)
  experiencePlaces: z.array(z.string().max(60)).max(20).optional(),
  yearsExperience: z.number().int().min(0).max(80).nullable().optional(),
  monthsExperience: z.number().int().min(0).max(11).nullable().optional(),
  workType: z.array(z.string().max(40)).max(10).optional(),

  // Availability (step 11)
  availabilityDays: z.array(z.string().max(10)).max(7).optional(),
  availabilityTimes: z.array(z.string().max(20)).max(5).optional(),
  travelDistanceKm: z.number().int().min(0).max(500).nullable().optional(),

  // Mobile + CASL (step 12)
  phone: z.string().max(40).optional(),
  smsConsent: z.boolean().optional(),
  emailConsent: z.boolean().optional(),
  consentVersion: z.string().max(40).optional(),
});

const VALID_DECLARATION_KEYS = [
  "eligible_to_work",
  "criminal_conviction",
  "liability_insurance",
  "licence_active",
  "student_enrolled",
  "assistant_experience",
] as const;

const declarationItem = z.object({
  questionKey: z.enum(VALID_DECLARATION_KEYS),
  /** The wording version on screen. The stored text comes from the server. */
  questionVersion: z.string().min(1).max(40),
  answer: z.boolean(),
});

export const saveDeclarationsSchema = z.object({
  declarations: z.array(declarationItem).min(1).max(10),
});

export const submitSchema = z.object({
  fullName: optionalText(z.string().trim().max(200)),
});

export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type SaveStepInput = z.infer<typeof saveStepSchema>;
export type SaveDeclarationsInput = z.infer<typeof saveDeclarationsSchema>;
