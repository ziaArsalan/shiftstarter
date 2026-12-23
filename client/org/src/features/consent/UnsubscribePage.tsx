import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "@shared/lib/api";
import { Button } from "@shared/components/Button";
import { Card } from "@shared/components/Card";

/** The unsubscribe link in shift-alert emails. Works without signing in. */
export function UnsubscribePage() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get("token") ?? "");
  const stop = useMutation({
    mutationFn: () => api("/consent/unsubscribe", { method: "POST", body: { token } }),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 flex justify-center">
          <img src="/shiftstarter-logo.png" alt="ShiftStarter" className="h-10 w-auto" />
        </Link>
        <Card>
          {stop.isSuccess ? (
            <div role="status">
              <h1 className="text-xl font-bold text-brand-navy">You're unsubscribed</h1>
              <p className="mt-2 text-sm text-slate-600">
                We won't email you shift alerts, offers or news. You'll still get emails about your own account and
                bookings. You can turn alerts back on in your profile.
              </p>
            </div>
          ) : (
            <>
              <h1 className="text-xl font-bold text-brand-navy">Stop shift alert emails?</h1>
              <p className="mt-2 text-sm text-slate-600">
                You'll still get emails about your own account and bookings.
              </p>
              {(stop.isError || !token) && (
                <p role="alert" className="mt-3 text-sm font-medium text-red-600">
                  {token ? stop.error?.message : "This unsubscribe link isn't complete. Open it again from the email."}
                </p>
              )}
              <Button className="mt-5 w-full" onClick={() => stop.mutate()} loading={stop.isPending} disabled={!token}>
                Unsubscribe
              </Button>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
