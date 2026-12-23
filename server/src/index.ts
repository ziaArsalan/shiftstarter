import { env } from "./config/env.js";
import { createApp } from "./app.js";
import { startPaymentJobs } from "./modules/payments/payments.jobs.js";

const app = createApp();

app.listen(env.PORT, () => {
  console.log(`[server] API listening on http://localhost:${env.PORT}`);
  startPaymentJobs(); // Does nothing while payments are off.
});
