import { Icon } from "./Icon";

const SAMPLE_SHIFTS = [
  {
    role: "Pharmacist",
    when: "Sat · 9:00 AM – 5:00 PM",
    place: "Community pharmacy · 6 km away",
    rate: "$62/h",
    status: "Open",
    statusClass: "bg-emerald-50 text-emerald-700",
  },
  {
    role: "Pharmacy Technician",
    when: "Mon · 4:00 PM – 10:00 PM",
    place: "Clinic pharmacy · 11 km away",
    rate: "$34/h",
    status: "Applied",
    statusClass: "bg-blue-50 text-brand-blue",
  },
];

/**
 * Illustrative product mock-up for the hero, drawn in markup so it needs no image assets.
 * The values are sample data, so the whole figure is hidden from assistive technology.
 */
export function ProductPreview() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-blue/20 to-brand-azure/30 blur-2xl" />

      {/* Browser-style window: the shift feed */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-brand-navy/15">
        <div className="flex items-center gap-1.5 border-b border-slate-200 bg-surface-muted px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="ml-3 truncate rounded-md bg-white px-3 py-1 text-xs text-slate-500">
            shiftstarter.ca/worker/shifts
          </span>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <p className="text-base font-bold text-brand-navy">Find shifts</p>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-brand-navy">
              <Icon name="sliders" className="h-3.5 w-3.5" /> Filters
            </span>
          </div>

          {SAMPLE_SHIFTS.map((shift) => (
            <div key={shift.role} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-brand-navy">{shift.role}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                    <Icon name="clock" className="h-3.5 w-3.5 shrink-0" />
                    {shift.when}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                    <Icon name="mapPin" className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{shift.place}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-bold text-brand-navy">{shift.rate}</p>
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${shift.statusClass}`}>
                    {shift.status}
                  </span>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Icon name="gift" className="h-3.5 w-3.5" /> Earns a reward
                </span>
                <span className="rounded-full bg-brand-blue px-3 py-1 text-xs font-semibold text-white">
                  View shift
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Floating confirmation card */}
      <div className="absolute -bottom-6 -left-2 hidden w-56 rounded-xl border border-slate-200 bg-white p-4 shadow-xl sm:block lg:-left-8">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <Icon name="check" />
          </span>
          <div>
            <p className="text-sm font-bold text-brand-navy">Shift booked</p>
            <p className="text-xs text-slate-600">Terms agreed by both sides</p>
          </div>
        </div>
      </div>

      {/* Floating verified chip */}
      <div className="absolute -right-2 -top-4 hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-lg sm:flex lg:-right-4">
        <span className="text-brand-blue">
          <Icon name="shieldCheck" />
        </span>
        <span className="text-xs font-bold text-brand-navy">Credentials verified</span>
      </div>
    </div>
  );
}
