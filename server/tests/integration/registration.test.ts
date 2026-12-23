import { randomUUID } from "node:crypto";
import type { WorkerRole } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureMailer } from "../../src/lib/email/mailer.js";
import type { EmailMessage } from "../../src/lib/email/types.js";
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
        .map(([questionKey, answer]) => ({ questionKey, answer, questionVersion: "v1", questionText: questionKey })),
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
