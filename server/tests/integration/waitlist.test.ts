import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { WAITLIST_CONSENT } from "../../src/modules/waitlist/waitlist.schemas.js";
import { listWaitlist } from "../../src/modules/waitlist/waitlist.service.js";
import { prisma } from "./fixtures.js";

/** The landing page waitlist, over HTTP, against the LOCAL database. */

const RUN = randomUUID().slice(0, 8);
const server = createApp().listen(0, "127.0.0.1");
const url = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
const mail = (n: string) => `${n}-${RUN}@test.local`;
const join = (body: object) =>
  fetch(`${url()}/waitlist`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "waitlist-test" },
    body: JSON.stringify({ name: "Alex Nguyen", role: "PHARMACY_INTERN", ...body }),
  });
const find = (email: string) => prisma.waitlistEntry.findUnique({ where: { email } });
const yes = { emailConsent: true, consentVersion: WAITLIST_CONSENT.version };

afterAll(async () => {
  await prisma.waitlistEntry.deleteMany({ where: { email: { endsWith: `-${RUN}@test.local` } } });
  await new Promise((done) => server.close(done));
});

describe("waitlist", () => {
  it("saves the person, with proof of a yes to emails", async () => {
    const res = await join({ email: ` ${mail("Alex").toUpperCase()} `, city: "Toronto", ...yes });
    expect(res.status).toBe(201);
    expect(await find(mail("alex"))).toMatchObject({
      name: "Alex Nguyen",
      role: "PHARMACY_INTERN",
      city: "Toronto",
      emailConsent: true,
      consentText: WAITLIST_CONSENT.text,
      consentAt: expect.any(Date),
      userAgent: "waitlist-test",
    });
  });

  it("an unticked box is saved as no consent", async () => {
    expect((await join({ email: mail("quiet") })).status).toBe(201);
    expect(await find(mail("quiet"))).toMatchObject({ emailConsent: false, consentText: null, consentAt: null });
  });

  it("joining again answers the same, keeps the first details, and can only add a yes", async () => {
    const email = mail("twice");
    const first = await join({ email });
    const again = await join({ email, name: "Someone Else", role: "PHARMACY_OWNER", ...yes });
    expect([again.status, await again.json()]).toEqual([first.status, await first.json()]);
    const saved = await find(email);
    expect(saved).toMatchObject({ name: "Alex Nguyen", role: "PHARMACY_INTERN", emailConsent: true });
    await join({ email });
    expect(await find(email)).toEqual(saved);
  });

  it("the same email sent several times at once makes one entry", async () => {
    const email = mail("burst");
    const all = await Promise.all([1, 2, 3, 4].map(() => join({ email, ...yes })));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(await prisma.waitlistEntry.count({ where: { email } })).toBe(1);
  });

  it("refuses a bad email, a missing name, an unknown role and old consent wording", async () => {
    for (const body of [
      { email: "nope" },
      { email: mail("bad"), name: "  " },
      { email: mail("bad"), role: "DENTIST" },
      { email: mail("bad"), emailConsent: true, consentVersion: "old" },
    ]) {
      expect((await join(body)).status).toBe(422);
    }
    expect(await find(mail("bad"))).toBeNull();
  });

  it("only admins can read the list", async () => {
    expect((await fetch(`${url()}/admin/waitlist`)).status).toBe(401);
    const { entries, total } = await listWaitlist({ role: "PHARMACY_INTERN", page: 1, pageSize: 100 });
    expect(entries.map((e) => e.email)).toContain(mail("alex"));
    expect(total).toBeGreaterThanOrEqual(entries.length);
    expect(entries[0]).not.toHaveProperty("ipAddress");
  });
});
