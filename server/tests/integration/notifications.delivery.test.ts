import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createConsoleProvider } from "../../src/lib/email/console.js";
import { configureMailer } from "../../src/lib/email/mailer.js";
import type { EmailMessage } from "../../src/lib/email/types.js";
import { applyToShift, updateApplication } from "../../src/modules/applications/applications.service.js";
import { updateBooking } from "../../src/modules/bookings/bookings.service.js";
import { deliverEmail, runEmailJobs } from "../../src/modules/notifications/notifications.delivery.js";
import { createNotifications } from "../../src/modules/notifications/notifications.service.js";
import { cleanup, createOrg, createShift, createWorker, prisma } from "./fixtures.js";

/** ADR-020 queue against the LOCAL database. Checks only its own rows: other test files queue email too. */

let sent: EmailMessage[] = [];
let failing = false;
beforeEach(() => {
  sent = [];
  failing = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  configureMailer({
    provider: {
      name: "fake",
      deliversMail: true,
      async send(m) {
        if (failing) throw new Error("down");
        sent.push(m);
        return {};
      },
    },
    appBaseUrl: "https://app.test",
    exposeLinksWhenUnsent: false,
  });
});
afterAll(cleanup);

const queued = (userId: string) =>
  prisma.notificationDelivery.findMany({ where: { notification: { userId } }, include: { notification: true } });

async function booked() {
  const org = await createOrg();
  const shift = await createShift(org);
  const w = await createWorker();
  const { application } = await applyToShift(w.caller, shift.id, {});
  const { booking } = await updateApplication(org.owner, application.id, { action: "ASSIGN" });
  return { org, w, id: booking!.id };
}

async function one() {
  const w = await createWorker();
  await createNotifications(prisma, [
    { userId: w.profileId, type: "T", title: "In-app only" },
    { userId: w.profileId, type: "T", title: "Also email", body: "Hi", email: { path: "/worker/payouts", button: "View pay" } },
  ]);
  const rows = await queued(w.profileId);
  expect(rows).toHaveLength(1);
  expect(rows[0]!.notification.title).toBe("Also email"); // The right row of the batch.
  return { w, id: rows[0]!.id };
}
const get = (id: string) => prisma.notificationDelivery.findUniqueOrThrow({ where: { id } });

describe("which events send email", () => {
  it("emails the worker when booked, with time, place and link, and the other side on a cancel", async () => {
    const { org, w, id } = await booked();
    await runEmailJobs();
    const [d] = await queued(w.profileId);
    await deliverEmail(d!.id); // No-op if the job already sent it.
    const mine = sent.filter((m) => m.text.includes(`/worker/bookings/${id}`));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.subject).toMatch(/^You're booked/);
    expect(mine[0]!.text).toMatch(/Main St, Toronto/);
    expect(mine[0]!.text).toMatch(/E[SD]T/);

    await updateBooking(w.caller, id, { action: "CANCEL", note: "Ill" });
    expect(await queued(w.profileId)).toHaveLength(1); // Not the person who cancelled.
    for (const u of [org.owner.userId, org.manager.userId]) {
      const rows = (await queued(u)).filter((r) => r.notification.type === "BOOKING_CANCELLED");
      expect(rows.map((r) => r.path)).toEqual([`/org/bookings/${id}`]);
    }
  });

  it("a rolled-back change queues nothing", async () => {
    const w = await createWorker();
    await expect(
      prisma.$transaction(async (tx) => {
        await createNotifications(tx, [{ userId: w.profileId, type: "T", title: "x", email: { path: "/", button: "b" } }]);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await queued(w.profileId)).toHaveLength(0);
  });
});

describe("sending", () => {
  it("simultaneous runs send once", async () => {
    const { id } = await one();
    await Promise.all(Array.from({ length: 6 }, () => deliverEmail(id)));
    expect(sent.filter((m) => m.idempotencyKey === `notification-${id}`)).toHaveLength(1);
    expect(await get(id)).toMatchObject({ status: "SENT", attempts: 1, nextAttemptAt: null });
  });

  it("retries an outage with the same key, then succeeds", async () => {
    const { id } = await one();
    failing = true;
    const t0 = Date.now() + 1000;
    await deliverEmail(id, new Date(t0));
    expect(await get(id)).toMatchObject({ status: "PENDING", attempts: 1, nextAttemptAt: new Date(t0 + 60_000) });
    await deliverEmail(id, new Date(t0 + 30_000)); // Too early.
    expect((await get(id)).attempts).toBe(1);
    failing = false;
    await deliverEmail(id, new Date(t0 + 61_000));
    expect((await get(id)).status).toBe("SENT");
  });

  it("gives up after six failures", async () => {
    const { id } = await one();
    failing = true;
    for (let i = 0; i < 8; i++) {
      const next = (await get(id)).nextAttemptAt;
      if (next) await deliverEmail(id, next);
    }
    expect(await get(id)).toMatchObject({ status: "FAILED", attempts: 6, nextAttemptAt: null });
  });

  it("skips suspended accounts, stale news and a server without email", async () => {
    const suspended = await one();
    await prisma.profile.update({ where: { id: suspended.w.profileId }, data: { status: "SUSPENDED" } });
    await deliverEmail(suspended.id);
    expect((await get(suspended.id)).status).toBe("SKIPPED");

    const stale = await one();
    await deliverEmail(stale.id, new Date(Date.now() + 21 * 3_600_000));
    expect((await get(stale.id)).status).toBe("FAILED");
    expect(sent.filter((m) => [suspended.id, stale.id].some((i) => m.idempotencyKey?.endsWith(i)))).toHaveLength(0);

    configureMailer({ provider: createConsoleProvider({ logBody: false }), appBaseUrl: "https://app.test", exposeLinksWhenUnsent: false });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const off = await one();
    await deliverEmail(off.id);
    expect((await get(off.id)).status).toBe("SKIPPED");
  });
});
