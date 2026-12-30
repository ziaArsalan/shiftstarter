import type { Prisma } from "@prisma/client";
import { AppError } from "../../lib/errors.js";
import { appUrl } from "../../lib/email/mailer.js";
import { paymentsConfig, paymentsEnabled } from "../../lib/payments/config.js";
import { prisma } from "../../lib/prisma.js";
import { setPayoutsReady } from "./payouts.service.js";

/**
 * Card and payout setup, payment history and admin views (ADR-019). Card and
 * bank details are typed only on Stripe's pages. Stripe ids never leave the API.
 */

export interface Paging {
  page: number;
  pageSize: number;
}

const historyInclude = {
  booking: {
    select: {
      id: true,
      agreedStartAt: true,
      shift: {
        select: {
          title: true,
          location: { select: { name: true, city: true } },
          organization: { select: { id: true, name: true } },
        },
      },
      worker: { select: { id: true, profile: { select: { fullName: true } } } },
    },
  },
} satisfies Prisma.PaymentInclude;

type HistoryRow = Prisma.PaymentGetPayload<{ include: typeof historyInclude }>;

const shiftRef = (p: HistoryRow) => ({
  bookingId: p.booking.id,
  shiftTitle: p.booking.shift.title,
  shiftDate: p.booking.agreedStartAt,
  locationName: p.booking.shift.location.name,
  city: p.booking.shift.location.city,
});

function chargeView(p: HistoryRow) {
  return {
    id: p.id,
    status: p.status,
    amountCents: p.amountCents,
    payCents: p.payCents,
    reimbursementCents: p.reimbursementCents,
    boostCents: p.boostCents,
    platformFeeCents: p.platformFeeCents,
    taxCents: p.taxCents,
    refundedCents: p.refundedCents,
    disputed: p.disputedAt !== null,
    failureReason: p.failureReason,
    nextAttemptAt: p.status === "FAILED" ? p.nextAttemptAt : null,
    paidAt: p.webhookConfirmedAt,
    createdAt: p.createdAt,
    workerName: p.booking.worker.profile.fullName,
    ...shiftRef(p),
  };
}

// ---------------------------------------------------------------------------
// Owner
// ---------------------------------------------------------------------------

export async function getBilling(organizationId: string) {
  const [org, failedPayments] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    prisma.payment.count({ where: { type: "CHARGE", status: "FAILED", booking: { shift: { organizationId } } } }),
  ]);
  return {
    enabled: paymentsEnabled(),
    card: org.stripePaymentMethodId ? { brand: org.cardBrand, last4: org.cardLast4 } : null,
    failedPayments,
  };
}

export async function startCardSetup(organizationId: string, userId: string) {
  const { gateway } = paymentsConfig();
  const [org, owner] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    prisma.profile.findUniqueOrThrow({ where: { id: userId }, select: { email: true } }),
  ]);
  let customerId = org.stripeCustomerId;
  if (!customerId) {
    const created = await gateway.createCustomer({ id: org.id, name: org.name, email: owner.email });
    // Two clicks at once: the first one wins and both use its customer.
    await prisma.organization.updateMany({
      where: { id: org.id, stripeCustomerId: null },
      data: { stripeCustomerId: created },
    });
    customerId = (await prisma.organization.findUniqueOrThrow({ where: { id: org.id } })).stripeCustomerId!;
  }
  return {
    url: await gateway.createCardSetupUrl({
      customerId,
      successUrl: appUrl("/org/billing?card=saved"),
      cancelUrl: appUrl("/org/billing"),
    }),
  };
}

export async function listOrgPayments(organizationId: string, { page, pageSize }: Paging) {
  const where: Prisma.PaymentWhereInput = { type: "CHARGE", booking: { shift: { organizationId } } };
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: historyInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.payment.count({ where }),
  ]);
  return { payments: rows.map(chargeView), total, page, pageSize };
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

export async function getPayouts(workerId: string) {
  const find = () => prisma.workerProfile.findUniqueOrThrow({ where: { id: workerId } });
  let worker = await find();
  let checking = false;
  if (paymentsEnabled() && worker.stripeAccountId && !worker.payoutsReady) {
    // Back from Stripe before its webhook arrived: ask directly.
    try {
      const state = await paymentsConfig().gateway.getAccountState(worker.stripeAccountId);
      checking = state === "CHECKING";
      if (state === "READY") {
        await setPayoutsReady(worker.stripeAccountId, true);
        worker = await find();
      }
    } catch (err) {
      console.error("[payments] could not refresh payout status", { workerId, err });
    }
  }
  const [held, bank] = await Promise.all([
    prisma.payment.aggregate({
      where: { type: "PAYOUT", status: { in: ["PENDING", "FAILED"] }, booking: { workerId, payments: { none: { type: "CHARGE", status: "REFUNDED" } } } },
      _sum: { amountCents: true },
    }),
    // Read from Stripe each time, so a change made there shows here. The page works without it.
    paymentsEnabled() && worker.stripeAccountId && worker.payoutsReady
      ? paymentsConfig()
          .gateway.getPayoutBank(worker.stripeAccountId)
          .catch((err: unknown) => {
            console.error("[payments] could not read the payout bank", { workerId, err });
            return null;
          })
      : null,
  ]);
  return {
    enabled: paymentsEnabled(),
    status: worker.payoutsReady ? "READY" : checking ? "CHECKING" : worker.stripeAccountId ? "INCOMPLETE" : "NOT_STARTED",
    waitingCents: held._sum.amountCents ?? 0,
    bank,
  };
}

/** Bank details are changed on Stripe's page only: ShiftStarter never handles them. */
export async function managePayouts(workerId: string) {
  const { gateway } = paymentsConfig();
  const worker = await prisma.workerProfile.findUniqueOrThrow({ where: { id: workerId }, select: { stripeAccountId: true, payoutsReady: true } });
  if (!worker.stripeAccountId || !worker.payoutsReady) throw AppError.conflict("Finish setting up payouts first.");
  return { url: await gateway.createDashboardUrl(worker.stripeAccountId) };
}

export async function startPayoutSetup(workerId: string) {
  const { gateway } = paymentsConfig();
  const worker = await prisma.workerProfile.findUniqueOrThrow({
    where: { id: workerId },
    include: { profile: { select: { email: true } } },
  });
  let accountId = worker.stripeAccountId;
  if (!accountId) {
    const created = await gateway.createWorkerAccount({ id: worker.id, email: worker.profile.email });
    await prisma.workerProfile.updateMany({
      where: { id: worker.id, stripeAccountId: null },
      data: { stripeAccountId: created },
    });
    accountId = (await prisma.workerProfile.findUniqueOrThrow({ where: { id: worker.id } })).stripeAccountId!;
  }
  return {
    url: await gateway.createOnboardingUrl({
      accountId,
      returnUrl: appUrl("/worker/payouts?setup=done"),
      refreshUrl: appUrl("/worker/payouts?setup=expired"),
    }),
  };
}

export async function listWorkerPayments(workerId: string, { page, pageSize }: Paging) {
  const where: Prisma.PaymentWhereInput = { type: "PAYOUT", booking: { workerId } };
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: historyInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.payment.count({ where }),
  ]);
  return {
    // Only the worker's own money: never the fee, the boost or Stripe's wording.
    payments: rows.map((p) => ({
      id: p.id,
      status: p.status,
      amountCents: p.amountCents,
      payCents: p.payCents,
      reimbursementCents: p.reimbursementCents,
      sentAt: p.stripeTransferId ? p.updatedAt : null,
      createdAt: p.createdAt,
      pharmacyName: p.booking.shift.organization.name,
      ...shiftRef(p),
    })),
    total,
    page,
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// Super admin
// ---------------------------------------------------------------------------

export type AdminPaymentFilter = "ALL" | "FAILED" | "DISPUTED" | "REFUNDED";

export async function listAdminPayments(filter: AdminPaymentFilter, { page, pageSize }: Paging) {
  const where: Prisma.PaymentWhereInput = {
    type: "CHARGE",
    ...(filter === "FAILED" ? { status: "FAILED" } : {}),
    ...(filter === "DISPUTED" ? { disputedAt: { not: null } } : {}),
    ...(filter === "REFUNDED" ? { refundedCents: { gt: 0 } } : {}),
  };
  const [rows, total, problems] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: historyInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.payment.count({ where }),
    prisma.stripeEvent.findMany({
      where: { processedAt: null, error: { not: null } },
      select: { id: true, type: true, error: true, receivedAt: true },
      orderBy: { receivedAt: "desc" },
      take: 20,
    }),
  ]);
  const payouts = await prisma.payment.findMany({
    where: { type: "PAYOUT", bookingId: { in: rows.map((r) => r.bookingId) } },
    select: { bookingId: true, status: true, amountCents: true, failureReason: true },
  });
  const payoutOf = new Map(payouts.map(({ bookingId, ...p }) => [bookingId, p]));
  return {
    enabled: paymentsEnabled(),
    payments: rows.map((p) => ({
      ...chargeView(p),
      pharmacyName: p.booking.shift.organization.name,
      payout: payoutOf.get(p.bookingId) ?? null,
      canRefund: p.status === "SUCCEEDED" && p.stripeChargeId !== null && p.disputedAt === null,
    })),
    /** Stripe events that keep failing and need a person. */
    problems,
    total,
    page,
    pageSize,
  };
}

/** Asks Stripe for a full refund. The webhook then reverses the pay and the rewards. */
export async function refundPayment(adminId: string, paymentId: string, reason: string) {
  const { gateway } = paymentsConfig();
  const p = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!p || p.type !== "CHARGE") throw AppError.notFound("Payment not found");
  if (p.status !== "SUCCEEDED" || !p.stripeChargeId || !p.stripePaymentIntentId) {
    throw AppError.conflict("Only a completed payment can be refunded.");
  }
  if (p.disputedAt) throw AppError.conflict("This payment is disputed. Answer the dispute in Stripe instead.");
  await gateway.refund({ paymentId: p.id, paymentIntentId: p.stripePaymentIntentId, adminId, reason });
  return { requested: true };
}

/** Hours a pharmacy questioned, waiting for an admin. */
export async function listQueriedHours() {
  const rows = await prisma.booking.findMany({
    where: { hoursQueriedAt: { not: null }, hoursConfirmedAt: null, hoursWaivedAt: null },
    include: {
      shift: { select: { title: true, organization: { select: { name: true } } } },
      worker: { select: { profile: { select: { fullName: true, email: true } } } },
    },
    orderBy: { hoursQueriedAt: "asc" },
    take: 100,
  });
  return {
    bookings: rows.map((b) => ({
      id: b.id,
      shiftTitle: b.shift.title,
      pharmacyName: b.shift.organization.name,
      workerName: b.worker.profile.fullName ?? b.worker.profile.email,
      agreedStartAt: b.agreedStartAt,
      agreedEndAt: b.agreedEndAt,
      checkedInAt: b.checkedInAt,
      completedAt: b.completedAt,
      queriedAt: b.hoursQueriedAt,
      note: b.hoursQueryNote,
    })),
  };
}
