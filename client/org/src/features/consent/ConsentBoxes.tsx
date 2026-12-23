import { useQuery } from "@tanstack/react-query";
import { api } from "@shared/lib/api";

export interface ConsentWording {
  version: string;
  smsTitle: string;
  smsIntro: string;
  sms: string;
  smsFrequency: string;
  emailTitle: string;
  email: string;
  sender: string;
}

/** The server owns the wording, because it stores exactly what the worker agreed to. */
export function useConsentWording() {
  return useQuery({
    queryKey: ["consent-wording"],
    queryFn: () => api<{ wording: ConsentWording }>("/consent/wording"),
    select: (r) => r.wording,
  });
}

interface Props {
  sms: boolean;
  email: boolean;
  onChange: (channel: "smsConsent" | "emailConsent", value: boolean) => void;
}

/** Two separate, optional yes boxes. Never pre-tick them for someone who hasn't said yes. */
export function ConsentBoxes({ sms, email, onChange }: Props) {
  const { data: w, isError } = useConsentWording();
  if (!w) {
    return (
      <p className="text-sm text-slate-500">
        {isError ? "We couldn't load the alert choices. You can set them later in your profile." : "Loading…"}
      </p>
    );
  }
  const box = (channel: "smsConsent" | "emailConsent", checked: boolean, text: string) => (
    <label className="mt-2 flex cursor-pointer gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(channel, e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 text-brand-blue focus:ring-brand-blue"
      />
      <span className="text-sm leading-relaxed text-gray-700">{text}</span>
    </label>
  );
  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-brand-navy">{w.smsTitle}</h3>
        <p className="mt-1 text-sm text-gray-600">{w.smsIntro}</p>
        {box("smsConsent", sms, w.sms)}
        <p className="mt-2 text-xs text-gray-600">{w.smsFrequency}</p>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-brand-navy">{w.emailTitle}</h3>
        {box("emailConsent", email, w.email)}
      </div>
      <p className="text-xs text-gray-600">{w.sender}</p>
    </div>
  );
}
