import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { WorkerRole } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureMailer } from "../../src/lib/email/mailer.js";
import type { EmailMessage } from "../../src/lib/email/types.js";
import { storage } from "../../src/lib/storage/index.js";
import { FunnelEvent, trackFunnelEvent } from "../../src/lib/analytics.js";
import type { AuthContext } from "../../src/middleware/auth.js";
import {
  decideVerification,
  getVerificationDetail,
  listPendingVerifications,
  revokeVerification,
  saveDeclarations,
  saveStep,
  sendOtp,
  submitRegistration,
  verifyOtp,
} from "../../src/modules/registration/registration.service.js";
import { reviewCredential } from "../../src/modules/admin/admin.service.js";
import { emailUnsubscribeUrl, unsubscribeEmail } from "../../src/modules/consent/consent.service.js";
import { CONSENT_VERSION } from "../../src/modules/consent/consent.wording.js";
import { LEGAL_QUESTION_TEXT, LEGAL_QUESTIONS_VERSION } from "../../src/modules/registration/registration.rules.js";
import { saveDeclarationsSchema } from "../../src/modules/registration/registration.schemas.js";
import { createCredential, deleteCredential, getCredentialFile } from "../../src/modules/workers/credentials.service.js";
import { updateProfile } from "../../src/modules/workers/workers.service.js";
import { cleanup, createAdmin, createWorker, prisma } from "./fixtures.js";

/** Registration, email codes and admin verification against the LOCAL database. */

afterAll(cleanup);

let inbox: EmailMessage[] = [];
const mailer = (opts: { delivers?: boolean; fails?: boolean; expose?: boolean }) =>
  configureMailer({
    provider: {
      name: "test",
      deliversMail: opts.delivers ?? true,
      async send(message) {
        if (opts.fails) throw new Error("upstream down");
        inbox.push(message);
        return {};
      },
    },
    appBaseUrl: "http://localhost:5173",
    exposeLinksWhenUnsent: opts.expose ?? false,
  });

beforeEach(() => {
  vi.restoreAllMocks();
  inbox = [];
  mailer({});
});

const authFor = (userId: string) => ({ userId, email: `${userId}@test.local` }) as AuthContext;
const codeFrom = (message: EmailMessage) => /\b\d{6}\b/.exec(message.text)![0];

const YES_TO_ALL_EXPECTED: Record<WorkerRole, Record<string, boolean>> = {
  PHARMACIST: { licence_active: true },
  PHARMACY_TECHNICIAN: { licence_active: true },
  PHARMACY_STUDENT: { student_enrolled: true },
  PHARMACY_ASSISTANT: { assistant_experience: true },
};

/** A worker who has filled in everything and is ready to submit. */
async function readyToSubmit(workerRole: WorkerRole, answers: Record<string, boolean> = {}, omit: string[] = []) {
  const w = await createWorker({ workerRole, registrationStatus: "STARTED" });
  const auth = authFor(w.profileId);
  await sendOtp(auth);
  await verifyOtp(auth, codeFrom(inbox.at(-1)!));
  await saveStep(auth, 12, {
    province: "ON",
    city: "Toronto",
    phone: "+14165550100",
    licenseNumber: `LIC-${randomUUID()}`,
    school: "University of Toronto",
    program: "PharmD",
  });
  const all: Record<string, boolean> = {
    eligible_to_work: true,
    criminal_conviction: false,
    liability_insurance: true,
    ...YES_TO_ALL_EXPECTED[workerRole],
    ...answers,
  };
  await saveDeclarations(
    auth,
    {
      declarations: Object.entries(all)
        .filter(([key]) => !omit.includes(key))
        .map(([questionKey, answer]) => ({ questionKey, answer, questionVersion: LEGAL_QUESTIONS_VERSION })),
    } as Parameters<typeof saveDeclarations>[1],
    {},
  );
  await prisma.credential.createMany({
    data: (["ID_FRONT", "ID_BACK", "LICENSE"] as const).map((type) => ({
      workerId: w.workerId,
      type,
      fileUrl: `test/${type}`,
      fileName: `${type}.png`,
      mimeType: "image/png",
      sizeBytes: 1,
    })),
  });
  return { ...w, auth };
}

const statusOf = async (id: string) =>
  (await prisma.workerProfile.findUniqueOrThrow({ where: { id } })).registrationStatus;

describe("email code", () => {
  it("is emailed, never returned, and never in the subject", async () => {
    const w = await createWorker({ registrationStatus: "STARTED" });
    expect(await sendOtp(authFor(w.profileId))).toEqual({ sent: true });
    expect(inbox[0]!.subject).not.toMatch(/\d{6}/);
    expect(await verifyOtp(authFor(w.profileId), codeFrom(inbox[0]!))).toEqual({ verified: true });
  });

  it.each([
    ["the provider fails", { fails: true }],
    ["no provider is set up", { delivers: false }],
  ])("reports an error without leaking the code when %s", async (_name, opts) => {
    const logged: unknown[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => void logged.push(...args));
    }
    mailer(opts);
    const w = await createWorker({ registrationStatus: "STARTED" });
    await expect(sendOtp(authFor(w.profileId))).rejects.toMatchObject({ status: 503, details: undefined });
    expect(logged.join(" ")).not.toMatch(/\b\d{6}\b/);
    // A code that never arrived doesn't count towards the hourly limit.
    expect(await prisma.emailOtp.count({ where: { profileId: w.profileId } })).toBe(0);
  });

  it("is returned only when development mode allows it", async () => {
    mailer({ delivers: false, expose: true });
    const w = await createWorker({ registrationStatus: "STARTED" });
    expect(await sendOtp(authFor(w.profileId))).toMatchObject({ sent: true, devCode: expect.stringMatching(/^\d{6}$/) });
  });

  it("stops accepting guesses after five wrong tries", async () => {
    const w = await createWorker({ registrationStatus: "STARTED" });
    const auth = authFor(w.profileId);
    await sendOtp(auth);
    const code = codeFrom(inbox[0]!);
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) await expect(verifyOtp(auth, wrong)).rejects.toMatchObject({ status: 422 });
    await expect(verifyOtp(auth, code)).rejects.toThrow(/too many/i);
  });

  it("is required before submitting", async () => {
    const w = await readyToSubmit("PHARMACIST");
    await prisma.emailOtp.deleteMany({ where: { profileId: w.profileId } });
    await expect(submitRegistration(w.auth)).rejects.toThrow(/verify your email/i);
  });
});

describe("submitting", () => {
  it.each(["PHARMACIST", "PHARMACY_TECHNICIAN", "PHARMACY_STUDENT", "PHARMACY_ASSISTANT"] as const)(
    "a %s with no conviction can submit, with nothing flagged",
    async (role) => {
      const w = await readyToSubmit(role);
      expect(await submitRegistration(w.auth)).toEqual({ submitted: true });
      expect(await statusOf(w.workerId)).toBe("PENDING_REVIEW");
      const detail = await getVerificationDetail(w.workerId);
      expect(detail.declarationsToReview).toEqual([]);
      expect(detail.unansweredDeclarations).toEqual([]);
    },
  );

  it.each([
    ["PHARMACIST", "criminal_conviction", true],
    ["PHARMACY_ASSISTANT", "assistant_experience", false],
    ["PHARMACY_ASSISTANT", "liability_insurance", false],
  ] as const)("a %s answering %s = %s can submit and is flagged for the admin", async (role, key, answer) => {
    const w = await readyToSubmit(role, { [key]: answer });
    await submitRegistration(w.auth);
    expect((await getVerificationDetail(w.workerId)).declarationsToReview).toEqual([key]);
    const queue = await listPendingVerifications(1, 100);
    expect(queue.workers.find((q) => q.id === w.workerId)?.declarationsToReview).toEqual([key]);
  });

  it("an unanswered question still blocks", async () => {
    const w = await readyToSubmit("PHARMACIST", {}, ["criminal_conviction"]);
    await expect(submitRegistration(w.auth)).rejects.toMatchObject({
      status: 422,
      details: [expect.stringMatching(/legal questions/i)],
    });
  });

  it("saves the typed name, and refuses a licence number that is already registered", async () => {
    const first = await readyToSubmit("PHARMACIST");
    await submitRegistration(first.auth, "Jo Smith");
    const saved = await prisma.profile.findUniqueOrThrow({ where: { id: first.profileId } });
    expect(saved.fullName).toBe("Jo Smith");

    const second = await readyToSubmit("PHARMACIST");
    const { licenseNumber } = await prisma.workerProfile.findUniqueOrThrow({ where: { id: first.workerId } });
    await prisma.workerProfile.update({ where: { id: second.workerId }, data: { licenseNumber } });
    await expect(submitRegistration(second.auth, "Copy")).rejects.toMatchObject({
      status: 422,
      details: [expect.stringMatching(/licence number already exists/i)],
    });
    expect(await statusOf(second.workerId)).not.toBe("PENDING_REVIEW");
  });

  it("freezes answers while the admin reviews them", async () => {
    const w = await readyToSubmit("PHARMACIST");
    await submitRegistration(w.auth);
    await expect(saveStep(w.auth, 5, { licenseNumber: "OTHER" })).rejects.toMatchObject({ status: 409 });
    await expect(saveDeclarations(w.auth, { declarations: [] }, {})).rejects.toMatchObject({ status: 409 });
  });
});

describe("admin decision", () => {
  it("simultaneous approvals credit one bonus, and revoking reverses it", async () => {
    const admin = await createAdmin();
    const w = await readyToSubmit("PHARMACIST");
    await submitRegistration(w.auth);
    await Promise.allSettled([1, 2, 3, 4].map(() => decideVerification(w.workerId, "approve", admin)));
    expect(await statusOf(w.workerId)).toBe("VERIFIED");
    const lines = () =>
      prisma.rewardTransaction.findMany({ where: { account: { workerId: w.workerId } }, orderBy: { createdAt: "asc" } });
    expect((await lines()).map((l) => [l.type, l.amountCents])).toEqual([["SIGNUP_BONUS", 500]]);

    await revokeVerification(w.workerId, admin, "test");
    expect(await statusOf(w.workerId)).toBe("REVOKED");
    expect((await lines()).map((l) => l.amountCents)).toEqual([500, -500]);
  });

  it("rejection needs a reason and lets the worker fix and resubmit", async () => {
    const admin = await createAdmin();
    const w = await readyToSubmit("PHARMACIST");
    await submitRegistration(w.auth);
    await expect(decideVerification(w.workerId, "reject", admin)).rejects.toMatchObject({ status: 422 });
    await decideVerification(w.workerId, "reject", admin, "Blurry photo");
    expect(await statusOf(w.workerId)).toBe("NEEDS_ATTENTION");
    expect(await submitRegistration(w.auth)).toEqual({ submitted: true });
  });

  it("cannot approve before submission", async () => {
    const admin = await createAdmin();
    const w = await readyToSubmit("PHARMACIST");
    await expect(decideVerification(w.workerId, "approve", admin)).rejects.toMatchObject({ status: 409 });
  });
});

describe("legal wording", () => {
  it("stores the server's wording, and refuses answers to an old version", async () => {
    const w = await readyToSubmit("PHARMACIST");
    const saved = await prisma.legalDeclaration.findMany({ where: { workerId: w.workerId } });
    expect(saved).toHaveLength(4);
    for (const d of saved) expect(d.questionText).toBe(LEGAL_QUESTION_TEXT[d.questionKey]);
    const old = { declarations: [{ questionKey: "eligible_to_work" as const, questionVersion: "v0", answer: true }] };
    await expect(saveDeclarations(w.auth, old, {})).rejects.toMatchObject({ status: 409 });
    // Extra text from the browser is dropped before it reaches the service.
    const parsed = saveDeclarationsSchema.parse({ declarations: [{ ...old.declarations[0], questionText: "fake" }] });
    expect(parsed.declarations[0]).not.toHaveProperty("questionText");
  });
});

describe("documents", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const file = { buffer: png, originalname: "id.png", size: png.length } as Express.Multer.File;
  let files: Set<string>;
  beforeEach(() => {
    files = new Set();
    vi.spyOn(storage, "save").mockImplementation(async (key) => void files.add(key));
    vi.spyOn(storage, "delete").mockImplementation(async (key) => void files.delete(key));
    vi.spyOn(storage, "exists").mockImplementation(async (key) => files.has(key));
    vi.spyOn(storage, "createReadStream").mockImplementation(async () => Readable.from(png));
  });
  const docs = (workerId: string) => prisma.credential.findMany({ where: { workerId }, orderBy: { createdAt: "asc" } });

  it("a replacement removes the old file of that type only", async () => {
    const w = await createWorker({ registrationStatus: "IN_PROGRESS" });
    const front = await createCredential(w.profileId, { type: "ID_FRONT", replace: true }, file);
    const back = await createCredential(w.profileId, { type: "ID_BACK", replace: true }, file);
    const next = await createCredential(w.profileId, { type: "ID_FRONT", replace: true }, file);
    expect((await docs(w.workerId)).map((d) => d.id).sort()).toEqual([back.id, next.id].sort());
    expect(files.size).toBe(2);
    expect(front.id).not.toBe(next.id);
    // Without `replace` (the Credentials page), a second file is added.
    await createCredential(w.profileId, { type: "ID_FRONT" }, file);
    expect(await docs(w.workerId)).toHaveLength(3);
  });

  it("keeps the old file when saving the new one fails", async () => {
    const w = await createWorker({ registrationStatus: "IN_PROGRESS" });
    const first = await createCredential(w.profileId, { type: "ID_FRONT", replace: true }, file);
    const bad = createCredential(w.profileId, { type: "ID_FRONT", replace: true, expiresAt: new Date("invalid") }, file);
    await expect(bad).rejects.toThrow();
    expect((await docs(w.workerId)).map((d) => d.id)).toEqual([first.id]);
    expect(files.size).toBe(1);
  });

  it("can't be changed while an admin reviews them", async () => {
    const w = await readyToSubmit("PHARMACIST");
    await submitRegistration(w.auth);
    await expect(createCredential(w.profileId, { type: "ID_FRONT", replace: true }, file)).rejects.toMatchObject({ status: 409 });
    await expect(deleteCredential(w.profileId, (await docs(w.workerId))[0]!.id)).rejects.toMatchObject({ status: 409 });
    expect(await docs(w.workerId)).toHaveLength(3);
    expect(files.size).toBe(0); // The refused upload left nothing behind.
  });

  it("a rejected document blocks approval, and must be replaced before resubmitting", async () => {
    const admin = await createAdmin();
    const w = await readyToSubmit("PHARMACIST");
    await submitRegistration(w.auth);
    const back = (await docs(w.workerId)).find((d) => d.type === "ID_BACK")!;
    await reviewCredential(admin, back.id, "reject", "Blurry");
    await expect(decideVerification(w.workerId, "approve", admin)).rejects.toThrow(/photo ID \(back\)/);

    await decideVerification(w.workerId, "reject", admin, "Blurry", [back.id]);
    expect((await docs(w.workerId)).map((d) => `${d.type} ${d.status}`).sort()).toEqual([
      "ID_BACK REJECTED",
      "ID_FRONT PENDING",
      "LICENSE PENDING",
    ]);
    await expect(submitRegistration(w.auth)).rejects.toMatchObject({ details: [expect.stringMatching(/back of your/i)] });
    await createCredential(w.profileId, { type: "ID_BACK", replace: true }, file);
    await submitRegistration(w.auth);
    await decideVerification(w.workerId, "approve", admin);
    expect((await docs(w.workerId)).every((d) => d.status === "APPROVED")).toBe(true);
  });

  it("refuses to reject another worker's document", async () => {
    const admin = await createAdmin();
    const [a, b] = [await readyToSubmit("PHARMACIST"), await readyToSubmit("PHARMACIST")];
    await submitRegistration(a.auth);
    const other = (await docs(b.workerId))[0]!;
    await expect(decideVerification(a.workerId, "reject", admin, "x", [other.id])).rejects.toMatchObject({ status: 409 });
    expect(await statusOf(a.workerId)).toBe("PENDING_REVIEW");
    expect((await docs(b.workerId))[0]!.status).toBe("PENDING");
  });

  it("logs admin views and decisions, but not the worker's own views", async () => {
    const admin = await createAdmin();
    const w = await readyToSubmit("PHARMACIST");
    const [d] = await docs(w.workerId);
    files.add(d!.fileUrl);
    await getCredentialFile({ userId: w.profileId, isSuperAdmin: false }, d!.id);
    await getCredentialFile({ userId: admin, isSuperAdmin: true }, d!.id);
    await submitRegistration(w.auth);
    await decideVerification(w.workerId, "approve", admin);
    await revokeVerification(w.workerId, admin, "Fraud");
    const { activity } = await getVerificationDetail(w.workerId);
    expect(activity.map((a) => a.action)).toEqual(["REGISTRATION_REVOKED", "REGISTRATION_APPROVED", "DOCUMENT_VIEWED"]);
    expect(activity[0]).toMatchObject({ detail: { reason: "Fraud" }, adminName: expect.stringMatching(/^admin/) });
  });
});

describe("message consent", () => {
  const history = (profileId: string) =>
    prisma.consentRecord.findMany({ where: { profileId }, orderBy: { createdAt: "asc" } });

  it("records each change with the wording, phone and address used, and ignores repeats", async () => {
    const w = await createWorker({ registrationStatus: "IN_PROGRESS" });
    const auth = authFor(w.profileId);
    const yes = { phone: "+14165550123", smsConsent: true, emailConsent: false, consentVersion: CONSENT_VERSION };
    await saveStep(auth, 12, yes, { ip: "203.0.113.7", userAgent: "Test" });
    await saveStep(auth, 12, yes);
    await updateProfile(w.profileId, { smsConsent: false, city: "Ottawa" });
    await updateProfile(w.profileId, { smsConsent: true, consentVersion: CONSENT_VERSION });
    const rows = await history(w.profileId);
    expect(rows.map((r) => `${r.channel} ${r.granted} ${r.source}`)).toEqual([
      "SMS true REGISTRATION",
      "SMS false SETTINGS",
      "SMS true SETTINGS",
    ]);
    expect(rows[0]).toMatchObject({
      phone: "+14165550123",
      ipAddress: "203.0.113.7",
      wordingVersion: CONSENT_VERSION,
      wordingText: expect.stringContaining("Yes, text me."),
      unsubscribeToken: null,
    });
  });

  it("needs the current wording for a yes, but never for a no", async () => {
    const w = await createWorker();
    await expect(updateProfile(w.profileId, { emailConsent: true })).rejects.toMatchObject({ status: 409 });
    await expect(updateProfile(w.profileId, { emailConsent: true, consentVersion: "v1-dec2026" })).rejects.toMatchObject({ status: 409 });
    expect(await history(w.profileId)).toHaveLength(0);
    await prisma.workerProfile.update({ where: { id: w.workerId }, data: { emailConsent: true } });
    expect(await updateProfile(w.profileId, { emailConsent: false })).toMatchObject({ emailConsent: false });
  });

  it("the unsubscribe link stops emails only, once, and proof outlives the account", async () => {
    const w = await createWorker();
    expect(await emailUnsubscribeUrl(w.profileId)).toBeNull();
    await updateProfile(w.profileId, { emailConsent: true, smsConsent: true, consentVersion: CONSENT_VERSION });
    const token = new URL((await emailUnsubscribeUrl(w.profileId))!).searchParams.get("token")!;
    await expect(unsubscribeEmail("x".repeat(43))).rejects.toMatchObject({ status: 404 });
    await Promise.all([1, 2, 3].map(() => unsubscribeEmail(token)));
    expect(await prisma.workerProfile.findUnique({ where: { id: w.workerId } })).toMatchObject({ emailConsent: false, smsConsent: true });
    expect((await history(w.profileId)).filter((r) => r.source === "UNSUBSCRIBE_LINK")).toHaveLength(1);
    expect(await emailUnsubscribeUrl(w.profileId)).toBeNull();
    await prisma.profile.delete({ where: { id: w.profileId } });
    expect(await history(w.profileId)).toHaveLength(3);
  });
});

describe("profile edits after verification", () => {
  it.each([{ licenseNumber: "NEW" }, { workerRole: "PHARMACY_TECHNICIAN" as const }, { school: "Elsewhere" }])(
    "refuses %o",
    async (change) => {
      const w = await createWorker();
      await expect(updateProfile(w.profileId, change)).rejects.toMatchObject({ status: 409 });
    },
  );

  it("still saves other details, and accepts unchanged identity values", async () => {
    const w = await createWorker();
    const saved = await updateProfile(w.profileId, { workerRole: "PHARMACIST", skills: ["IMMUNIZATION"], city: "Ottawa" });
    expect(saved).toMatchObject({ city: "Ottawa", skills: ["IMMUNIZATION"], registrationStatus: "VERIFIED" });
  });

  it("allows changes before submitting", async () => {
    const w = await createWorker({ registrationStatus: "IN_PROGRESS" });
    expect(await updateProfile(w.profileId, { licenseNumber: "NEW" })).toMatchObject({ licenseNumber: "NEW" });
  });
});

describe("analytics", () => {
  it("saves the event with its details", async () => {
    const w = await createWorker();
    await trackFunnelEvent(w.profileId, FunnelEvent.STEP_COMPLETED, { step: 3 });
    expect(await prisma.analyticsEvent.findMany({ where: { profileId: w.profileId } })).toMatchObject([
      { event: "step_completed", meta: { step: 3 } },
    ]);
  });
});
