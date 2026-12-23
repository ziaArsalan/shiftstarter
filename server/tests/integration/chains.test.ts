import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createChain, listChainRequests, resolveChainRequest } from "../../src/modules/chains/chains.service.js";
import { updateOrg } from "../../src/modules/orgs/orgs.service.js";
import { saveStep } from "../../src/modules/registration/registration.service.js";
import type { AuthContext } from "../../src/middleware/auth.js";
import { cleanup, createOrg, createWorker, prisma } from "./fixtures.js";

/** "Other" chain names and their admin review, against the LOCAL database. */

const made: string[] = [];
const uniqueName = (label: string) => `${label} ${randomUUID().slice(0, 8)}`;

afterAll(async () => {
  await cleanup();
  await prisma.pharmacyChain.deleteMany({ where: { id: { in: made } } });
});

const orgRow = (id: string) => prisma.organization.findUniqueOrThrow({ where: { id } });

async function newChain(name = uniqueName("Chain")) {
  const chain = await createChain({ name });
  made.push(chain.id);
  return chain;
}

describe("pharmacy chain typed under Other", () => {
  it("keeps one answer at a time", async () => {
    const { organizationId } = await createOrg();
    const chain = await newChain();

    await updateOrg(organizationId, { chainId: chain.id });
    await updateOrg(organizationId, { chainId: null, chainOther: "Corner Drugs" });
    expect(await orgRow(organizationId)).toMatchObject({ chainId: null, chainOther: "Corner Drugs" });

    await updateOrg(organizationId, { chainId: chain.id });
    expect(await orgRow(organizationId)).toMatchObject({ chainId: chain.id, chainOther: null });

    await updateOrg(organizationId, { chainOther: "Corner Drugs" });
    await updateOrg(organizationId, { chainId: null });
    expect(await orgRow(organizationId)).toMatchObject({ chainId: null, chainOther: null });
  });

  it("leaves a typed name alone when other details are saved", async () => {
    const { organizationId } = await createOrg();
    await updateOrg(organizationId, { chainOther: "Corner Drugs" });
    await updateOrg(organizationId, { description: "Open late" });
    expect((await orgRow(organizationId)).chainOther).toBe("Corner Drugs");
  });

  it("ADD creates the chain once and settles everyone who typed it", async () => {
    const [a, b] = [await createOrg(), await createOrg()];
    const name = uniqueName("Pharmacie Élan");
    await updateOrg(a.organizationId, { chainOther: name });
    await updateOrg(b.organizationId, { chainOther: name.toUpperCase() });
    expect((await listChainRequests()).filter((r) => r.typedName.toLowerCase() === name.toLowerCase())).toHaveLength(2);

    const { chain, updated } = await resolveChainRequest(a.organizationId, { action: "ADD" });
    made.push(chain!.id);
    expect(updated).toBe(2);
    expect(chain!.slug).toMatch(/^pharmacie-elan-/);
    for (const o of [a, b]) {
      expect(await orgRow(o.organizationId)).toMatchObject({ chainId: chain!.id, chainOther: null });
    }
    await expect(resolveChainRequest(b.organizationId, { action: "ADD" })).rejects.toMatchObject({ status: 409 });
  });

  it("ADD reuses a chain that is already in the catalog", async () => {
    const chain = await newChain();
    const { organizationId } = await createOrg();
    await updateOrg(organizationId, { chainOther: chain.name.toLowerCase() });
    expect((await resolveChainRequest(organizationId, { action: "ADD" })).chain!.id).toBe(chain.id);
  });

  it("LINK uses the chosen chain and DISMISS makes the pharmacy independent", async () => {
    const chain = await newChain();
    const [a, b] = [await createOrg(), await createOrg()];
    await updateOrg(a.organizationId, { chainOther: uniqueName("Typo") });
    await updateOrg(b.organizationId, { chainOther: uniqueName("Nonsense") });

    await resolveChainRequest(a.organizationId, { action: "LINK", chainId: chain.id });
    expect(await orgRow(a.organizationId)).toMatchObject({ chainId: chain.id, chainOther: null });
    await resolveChainRequest(b.organizationId, { action: "DISMISS" });
    expect(await orgRow(b.organizationId)).toMatchObject({ chainId: null, chainOther: null });
  });
});

it("saves and clears a student's graduation year", async () => {
  const w = await createWorker({ workerRole: "PHARMACY_STUDENT", registrationStatus: "IN_PROGRESS" });
  const auth = { userId: w.profileId, email: "student@test.local" } as AuthContext;
  const year = async () => (await prisma.workerProfile.findUniqueOrThrow({ where: { id: w.workerId } })).graduationYear;

  await saveStep(auth, 5, { school: "UOFT", program: "PHARMD", graduationYear: 2028 });
  expect(await year()).toBe(2028);
  await saveStep(auth, 5, { graduationYear: null });
  expect(await year()).toBeNull();
});
