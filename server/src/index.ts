import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { startLoop } from "./lib/jobs.js";
import { runEmailJobs } from "./modules/notifications/notifications.delivery.js";
import { runReminderJobs } from "./modules/notifications/reminders.service.js";
import { runPaymentJobs } from "./modules/payments/payments.jobs.js";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`[server] API listening on http://localhost:${env.PORT}`);
  startLoop("payments", runPaymentJobs, 60_000); // Does nothing while payments are off.
  startLoop("email", runEmailJobs, 30_000);
  startLoop("reminders", runReminderJobs, 5 * 60_000);
});
