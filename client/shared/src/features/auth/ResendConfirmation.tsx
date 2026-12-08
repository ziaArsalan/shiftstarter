import { useState } from "react";
import { Button } from "../../components/Button";
import { useAuth } from "./AuthContext";
import { RESEND_COOLDOWN_SECONDS, resendErrorMessage, useCooldown } from "./emailConfirmation";

interface ResendConfirmationProps {
  email: string;
  /** Start the cooldown immediately (an email was just sent, e.g. right after sign-up). */
  justSent?: boolean;
  className?: string;
}

/** "Resend email" button with a visible cooldown and inline success/error feedback. */
export function ResendConfirmation({ email, justSent = false, className = "" }: ResendConfirmationProps) {
  const { resendConfirmation } = useAuth();
  const { remaining, start } = useCooldown(justSent ? RESEND_COOLDOWN_SECONDS : 0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function resend() {
    setSending(true);
    setNotice(null);
    try {
      await resendConfirmation(email);
      setNotice({ kind: "ok", text: `We sent a new confirmation link to ${email}.` });
      start();
    } catch (err) {
      setNotice({ kind: "error", text: resendErrorMessage(err) });
      // Still pace retries so a rate-limited user isn't hammering the button.
      start();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={className}>
      <Button
        type="button"
        variant="secondary"
        className="w-full"
        onClick={() => void resend()}
        loading={sending}
        disabled={remaining > 0}
      >
        {remaining > 0 ? `Resend email in ${remaining}s` : "Resend confirmation email"}
      </Button>
      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`mt-2 text-center text-sm ${notice.kind === "error" ? "text-red-700" : "text-green-800"}`}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}
