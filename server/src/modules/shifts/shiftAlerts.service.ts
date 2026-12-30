import type { WorkerRole } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { formatShiftTime } from "../notifications/notifications.email.js";
import { createNotifications, NotificationType, toEach } from "../notifications/notifications.service.js";

const ROLE_LABEL: Record<WorkerRole, string> = {
  PHARMACIST: "Pharmacist",
  PHARMACY_TECHNICIAN: "Pharmacy Technician",
  PHARMACY_ASSISTANT: "Pharmacy Assistant",
  PHARMACY_INTERN: "Pharmacy Intern",
  PHARMACY_STUDENT: "Pharmacy Student",
};

/**
 * Tells every verified worker with the shift's role that it is open (in-app only).
 * Runs after commit and never throws: an alert must not stop a shift being posted.
 * Safe to repeat: a worker hears about the same shift once.
 */
export async function alertMatchingWorkers(shiftId: string, actorId: string): Promise<void> {
  try {
    const shift = await prisma.shift.findUnique({
      where: { id: shiftId },
      include: { location: true, organization: { select: { status: true } } },
    });
    // The same rules as the worker's search: nobody is sent to a shift they can't see.
    if (!shift || shift.status !== "OPEN" || shift.startAt <= new Date() || shift.organization.status !== "ACTIVE") return;
    const workers = await prisma.workerProfile.findMany({
      where: {
        workerRole: shift.roleRequired,
        registrationStatus: "VERIFIED",
        profileId: { not: actorId },
        profile: {
          status: "ACTIVE",
          notifications: { none: { type: NotificationType.SHIFT_POSTED, data: { path: ["shiftId"], equals: shiftId } } },
        },
      },
      select: { profileId: true },
    });
    const { location } = shift;
    await createNotifications(
      prisma,
      toEach(
        workers.map((w) => w.profileId),
        {
          type: NotificationType.SHIFT_POSTED,
          title: `New ${ROLE_LABEL[shift.roleRequired]} shift in ${location.city}`,
          body: `$${Number(shift.hourlyRate).toFixed(2)}/hour. ${formatShiftTime(shift.startAt, shift.endAt, location.state)}`,
          data: { shiftId },
        },
      ),
    );
  } catch (err) {
    console.error("[shifts] could not alert workers", { shiftId, err });
  }
}
