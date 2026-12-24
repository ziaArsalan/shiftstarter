import { prisma } from "../../lib/prisma.js";
import type { RequestMeta } from "../consent/consent.service.js";
import { WAITLIST_CONSENT, type JoinWaitlistInput, type ListWaitlistQuery } from "./waitlist.schemas.js";

/**
 * Save someone from the landing page. Anyone can type anyone's email here, so joining
 * again never changes the saved details and never says the email was already there.
 * It can only add a yes to emails that was missing.
 */
export async function joinWaitlist(input: JoinWaitlistInput, meta: RequestMeta = {}): Promise<void> {
  const proof = { ipAddress: meta.ip, userAgent: meta.userAgent?.slice(0, 500) };
  const consent = input.emailConsent
    ? { emailConsent: true, consentText: WAITLIST_CONSENT.text, consentAt: new Date() }
    : {};
  const { count } = await prisma.waitlistEntry.createMany({
    data: [
      { email: input.email, name: input.name, role: input.role, city: input.city || null, ...consent, ...proof },
    ],
    skipDuplicates: true,
  });
  if (count === 0 && input.emailConsent) {
    await prisma.waitlistEntry.updateMany({
      where: { email: input.email, emailConsent: false },
      data: { ...consent, ...proof },
    });
  }
}

export async function listWaitlist(query: ListWaitlistQuery) {
  const where = query.role ? { role: query.role } : {};
  const [entries, total] = await Promise.all([
    prisma.waitlistEntry.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: { id: true, name: true, email: true, role: true, city: true, emailConsent: true, createdAt: true },
    }),
    prisma.waitlistEntry.count({ where }),
  ]);
  return { entries, total };
}
