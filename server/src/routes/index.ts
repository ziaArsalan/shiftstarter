import { Router } from "express";
import { authRouter } from "../modules/auth/auth.routes.js";
import { workersRouter } from "../modules/workers/workers.routes.js";
import { orgsRouter } from "../modules/orgs/orgs.routes.js";
import { invitationsRouter } from "../modules/invitations/invitations.routes.js";
import { chainsRouter } from "../modules/chains/chains.routes.js";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { shiftsRouter } from "../modules/shifts/shifts.routes.js";
import { applicationsRouter } from "../modules/applications/applications.routes.js";
import { changeRequestsRouter } from "../modules/changeRequests/changeRequests.routes.js";
import { bookingsRouter } from "../modules/bookings/bookings.routes.js";
import { conversationsRouter } from "../modules/messages/messages.routes.js";
import { notificationsRouter } from "../modules/notifications/notifications.routes.js";
import { rewardsRouter } from "../modules/rewards/rewards.routes.js";
import { registrationRouter } from "../modules/registration/registration.routes.js";
import { paymentsRouter } from "../modules/payments/payments.routes.js";
import { consentRouter } from "../modules/consent/consent.routes.js";
import { waitlistRouter } from "../modules/waitlist/waitlist.routes.js";
import { placesRouter } from "../modules/places/places.routes.js";
import { devRouter } from "../modules/dev/dev.routes.js";
import { isProd } from "../config/env.js";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/workers", workersRouter);
apiRouter.use("/orgs", orgsRouter);
apiRouter.use("/invitations", invitationsRouter);
apiRouter.use("/chains", chainsRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/shifts", shiftsRouter);
apiRouter.use("/applications", applicationsRouter);
apiRouter.use("/change-requests", changeRequestsRouter);
apiRouter.use("/bookings", bookingsRouter);
apiRouter.use("/conversations", conversationsRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/rewards", rewardsRouter);
apiRouter.use("/payments", paymentsRouter);
apiRouter.use("/registration", registrationRouter);
apiRouter.use("/consent", consentRouter);
apiRouter.use("/waitlist", waitlistRouter);
apiRouter.use("/places", placesRouter);

// Simulated Stripe settlement/refund (plan Q-D4). NEVER mounted in production:
// there, /dev/* falls through to the 404 handler.
if (!isProd) {
  apiRouter.use("/dev", devRouter);
}
