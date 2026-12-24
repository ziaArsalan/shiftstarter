import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@shared/lib/api";
import { ctaGold } from "./styles";

/** The server stores its own copy of these words as proof. Change both together, with a new version
 *  (server/src/modules/waitlist/waitlist.schemas.ts). */
const CONSENT_VERSION = "waitlist-v1-dec2026";
const CONSENT_TEXT =
  "Yes — email me about Shift Starter AI's launch, shifts and RxRewards. I can unsubscribe anytime. (Optional; leave unchecked and we'll only use your details for your account.)";

const ROLES = [
  ["PHARMACIST", "Pharmacist"],
  ["PHARMACY_TECHNICIAN", "Pharmacy technician"],
  ["PHARMACY_ASSISTANT", "Pharmacy assistant"],
  ["PHARMACY_INTERN", "Pharmacy intern"],
  ["PHARMACY_STUDENT", "Pharmacy student"],
  ["PHARMACY_OWNER", "Pharmacy owner"],
] as const;

const label = "mt-4 block text-sm font-bold text-brand-navy";
const field =
  "mt-1 w-full rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-3 text-brand-navy placeholder:text-slate-400";

export function WaitlistForm() {
  const [state, setState] = useState<"idle" | "sending" | "joined">("idle");
  const [error, setError] = useState("");

  const done = useRef<HTMLDivElement>(null);

  // The message is much shorter than the form, so on a phone it can end up off screen.
  useEffect(() => {
    if (state === "joined") done.current?.scrollIntoView({ block: "center" });
  }, [state]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "sending") return;
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const name = text("name");
    const email = text("email");
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError("Add your name and a valid email so we can hold your spot.");
      return;
    }
    setError("");
    setState("sending");
    try {
      await api("/waitlist", {
        method: "POST",
        body: {
          name,
          email,
          role: text("role"),
          city: text("city") || undefined,
          emailConsent: form.has("emailConsent"),
          consentVersion: CONSENT_VERSION,
        },
      });
      setState("joined");
    } catch (err) {
      setState("idle");
      setError(
        err instanceof ApiError
          ? (err.details[0]?.message ?? err.message)
          : "We couldn't save your spot. Check your connection and try again.",
      );
    }
  }

  if (state === "joined") {
    return (
      <div ref={done} className="rounded-[26px] border border-slate-200 bg-white p-7 shadow-lg" role="status">
        <h3 className="font-archivo text-xl font-bold text-brand-navy">You're on the grid! 🏁</h3>
        <p className="mt-2 text-brand-ink">
          We'll email you when registration opens so you can get verified and claim your $5 RxRewards Hub Wallet
          bonus.
        </p>
      </div>
    );
  }

  return (
    <form
      className="rounded-[26px] border border-slate-200 bg-white p-7 shadow-lg"
      noValidate
      onSubmit={(e) => void submit(e)}
    >
      <h3 className="font-archivo text-xl font-bold text-brand-navy">Join the waitlist</h3>
      <p className="mt-1 text-sm text-slate-500">
        Registration is opening soon in Ontario. Join the waitlist and we'll email you when it's your turn to get
        verified.
      </p>

      <label htmlFor="join-name" className={label}>
        Full name
      </label>
      <input id="join-name" name="name" type="text" autoComplete="name" maxLength={120} placeholder="Alex Nguyen" className={field} />

      <label htmlFor="join-email" className={label}>
        Email
      </label>
      <input id="join-email" name="email" type="email" autoComplete="email" maxLength={254} placeholder="alex@example.ca" className={field} />

      <label htmlFor="join-role" className={label}>
        I am a…
      </label>
      <select id="join-role" name="role" className={field}>
        {ROLES.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>

      <label htmlFor="join-city" className={label}>
        City (Ontario first)
      </label>
      <input id="join-city" name="city" type="text" autoComplete="address-level2" maxLength={120} placeholder="Toronto" className={field} />

      <div className="mt-5 flex gap-3 rounded-xl border border-slate-200 bg-surface-paper p-4">
        <input type="checkbox" id="casl-join" name="emailConsent" className="mt-0.5 h-6 w-6 shrink-0 accent-brand-blue" />
        <label htmlFor="casl-join" className="text-sm text-brand-ink">
          {CONSENT_TEXT}
        </label>
      </div>

      <button type="submit" disabled={state === "sending"} className={`${ctaGold} mt-5 w-full disabled:opacity-60`}>
        {state === "sending" ? "Saving…" : "Save my spot 🏁"}
      </button>

      {error && (
        <div className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-bold text-red-700" role="alert">
          {error}
        </div>
      )}
    </form>
  );
}
