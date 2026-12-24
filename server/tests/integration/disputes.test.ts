import { afterAll, describe, expect, it } from "vitest";
import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import { raiseDisputeSchema, updateDisputeSchema } from "../../src/modules/disputes/disputes.schemas.js";
import { listDisputes, listMyDisputes, raiseDispute, updateDispute } from "../../src/modules/disputes/disputes.service.js";
import { cleanup, createAdmin, createOrg, createShift, createWorker, prisma } from "./fixtures.js";

/** Problem reports against the LOCAL database. */

afterAll(cleanup);

async function booked() {
  const org = await createOrg();
  const shift = await createShift(org);
  const w = await createWorker();
  const { application } = await applyToShift(w.caller, shift.id, {});
  const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
  return { org, w, bookingId: booking!.id };
}
const report = (bookingId: string, description = "My pay is missing an hour") => ({ bookingId, reason: "PAY" as const, description });

describe("problem reports", () => {
  it("only the booked worker can report a shift, and only they and admins see it", async () => {
    const admin = await createAdmin();
    const { org, w, bookingId } = await booked();
    const other = await createWorker();
    for (const c of [other.caller, org.owner]) {
      await expect(raiseDispute(c, report(bookingId))).rejects.toMatchObject({ status: 404 });
    }
    const { dispute } = await raiseDispute(w.caller, report(bookingId));
    expect(dispute).toMatchObject({ status: "OPEN", reasonLabel: "Pay wrong or late", bookingId });
    expect((await listMyDisputes(w.caller)).disputes).toHaveLength(1);
    expect((await listMyDisputes(other.caller)).disputes).toHaveLength(0);
    expect((await listDisputes({ filter: "OPEN", page: 1, pageSize: 100 })).disputes.map((d) => d.id)).toContain(dispute.id);
    expect(await prisma.notification.count({ where: { userId: admin, type: "DISPUTE_OPENED" } })).toBe(1);
  });

  it("two reports at once make one case", async () => {
    const { w, bookingId } = await booked();
    const r = await Promise.allSettled([1, 2, 3].map(() => raiseDispute(w.caller, report(bookingId))));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r) if (x.status === "rejected") expect(x.reason).toMatchObject({ status: 409 });
  });

  it("an answer reaches the worker, and a follow-up reopens the case with its history", async () => {
    const { w, bookingId } = await booked();
    const { dispute } = await raiseDispute(w.caller, report(bookingId));
    await updateDispute(dispute.id, { status: "UNDER_REVIEW" });
    await expect(updateDispute(dispute.id, { status: "UNDER_REVIEW" })).rejects.toMatchObject({ status: 409 });
    await updateDispute(dispute.id, { status: "RESOLVED", note: "We added the hour" });
    await expect(updateDispute(dispute.id, { status: "REJECTED", note: "Changed my mind" })).rejects.toMatchObject({ status: 409 });
    const told = await prisma.notification.findMany({ where: { userId: w.profileId, type: "DISPUTE_UPDATED" } });
    expect(told.map((n) => n.body)).toContain("We added the hour");

    const again = (await raiseDispute(w.caller, report(bookingId, "It is still missing today"))).dispute;
    expect(again).toMatchObject({ id: dispute.id, status: "OPEN", resolutionNote: null, resolvedAt: null });
    for (const part of ["My pay is missing an hour", "We added the hour", "It is still missing today"]) {
      expect(again.description).toContain(part);
    }
  });

  it("needs a real description, and a note to close a case", () => {
    expect(raiseDisputeSchema.safeParse(report("b", "  short  ")).success).toBe(false);
    expect(updateDisputeSchema.safeParse({ status: "RESOLVED" }).success).toBe(false);
    expect(updateDisputeSchema.safeParse({ status: "UNDER_REVIEW" }).success).toBe(true);
  });
});
