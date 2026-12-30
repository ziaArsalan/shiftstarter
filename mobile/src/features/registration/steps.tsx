import { useEffect, useRef, useState, type ComponentType } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAuth, useCooldown } from "../../contexts/AuthContext";
import { Text } from "../../components/Text";
import { CheckRow, Panel } from "../../components/kit";
import { ErrorBanner, Field, Input, NoticeBanner, ui } from "../../components/ui";
import { api, apiErrorText } from "../../lib/api";
import { formatPhone, isLicensed, isPostalCode, POSTAL_CODE_ERROR, type ConsentWording } from "../../lib/registration";
import * as O from "../../lib/registrationOptions";
import { colors } from "../../theme/colors";
import { DocumentsStep } from "./DocumentsStep";
import { ReviewStep } from "./ReviewStep";
import { Group, Options, StepFrame, type StepProps } from "./StepFrame";

/** Signs out, back to the welcome screen. Nothing is saved before the email is proven. */
function WrongEmail() {
  const { signOut } = useAuth();
  return (
    <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.textButton}>
      <Text style={ui.link}>Wrong email? Start over</Text>
    </Pressable>
  );
}

/** 1. A code by email proves the address belongs to the worker. */
function EmailStep({ progress, next, reload }: StepProps) {
  const email = progress.worker.email;
  const verified = progress.completedSteps.includes(1);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const cooldown = useCooldown();

  async function send() {
    const res = await api<{ sent: boolean; devCode?: string }>("/registration/otp/send", { method: "POST", body: { email } });
    setDevCode(res.devCode ?? null);
    setCode("");
    setSent(true);
    cooldown.start();
  }

  async function verify() {
    try {
      await api("/registration/otp/verify", { method: "POST", body: { code } });
    } catch (err) {
      setCode("");
      throw err;
    }
    await reload();
    next();
  }

  if (verified) {
    return (
      <StepFrame title="Your email is verified" sub={email} onContinue={async () => next()}>
        <NoticeBanner message="Nothing more to do here." />
      </StepFrame>
    );
  }
  if (!sent) {
    return (
      <StepFrame title="Verify your email" sub="We'll email you a 6-digit code to confirm this is your address." label="Send code" onContinue={send}>
        <Panel>
          <Text style={styles.strong}>{email}</Text>
        </Panel>
        <WrongEmail />
      </StepFrame>
    );
  }
  return (
    <StepFrame title="Check your email" sub={`Enter the 6-digit code we sent to ${email}.`} label="Verify" disabled={code.length !== 6} onContinue={verify}>
      <Input
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        placeholder="000000"
        accessibilityLabel="6-digit code"
        style={styles.code}
      />
      {devCode ? <Text style={ui.small}>Development code: {devCode}</Text> : null}
      <Pressable
        accessibilityRole="button"
        disabled={cooldown.remaining > 0}
        onPress={() => {
          setResendError(null);
          send().catch((err) => setResendError(apiErrorText(err)));
        }}
        style={styles.textButton}
      >
        <Text style={ui.link}>{cooldown.remaining > 0 ? `Resend in ${cooldown.remaining}s` : "Resend code"}</Text>
      </Pressable>
      {resendError ? <ErrorBanner message={resendError} /> : null}
      <WrongEmail />
    </StepFrame>
  );
}

/** 2 */
function ProvinceStep({ progress, save, next }: StepProps) {
  const [value, setValue] = useState(progress.worker.province ? [progress.worker.province] : []);
  return (
    <StepFrame
      title="Where are you located?"
      sub="Choose your province or territory."
      disabled={value.length === 0}
      onContinue={async () => {
        const province = value[0]!;
        // The licensing body follows the province, so a changed province must not keep the old one.
        const moved = province !== progress.worker.province && isLicensed(progress.worker.workerRole);
        await save({ province, ...(moved ? { licensingBody: O.LICENSING_BODIES[province], licensingBodyProvince: province } : {}) });
        next();
      }}
    >
      <Options options={O.PROVINCES} value={value} onChange={setValue} />
    </StepFrame>
  );
}

/** 3 */
function RoleStep({ progress, save, next }: StepProps) {
  const [role, setRole] = useState<string>(progress.worker.workerRole);
  const [referral, setReferral] = useState(progress.worker.referralCode ?? "");
  return (
    <StepFrame
      title="What's your role?"
      sub="This decides which questions and documents we ask for."
      onContinue={async () => {
        await save({ workerRole: role, ...(referral.trim() ? { referralCode: referral.trim() } : {}) });
        next();
      }}
    >
      {O.ROLES.map((r) => {
        const on = r.id === role;
        return (
          <Pressable
            key={r.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => setRole(r.id)}
            style={[styles.card, on && styles.cardOn]}
          >
            <Text style={styles.strong}>{r.label}</Text>
            <Text style={styles.hint}>{r.description}</Text>
          </Pressable>
        );
      })}
      <Field label="Referral code (optional)">
        <Input value={referral} onChangeText={setReferral} autoCapitalize="characters" autoCorrect={false} maxLength={60} />
      </Field>
    </StepFrame>
  );
}

/** 4. Every question needs an answer; no answer blocks the worker. */
function LegalStep({ progress, next, reload }: StepProps) {
  const [answers, setAnswers] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((progress.worker.legalDeclarations ?? []).map((d) => [d.questionKey, d.answer])),
  );
  const questions = progress.legalQuestions;
  const left = questions.filter((q) => answers[q.key] === undefined).length;
  return (
    <StepFrame
      title="A few legal questions"
      sub="Answer truthfully. Some answers just mean our team takes a closer look before you can apply."
      disabled={left > 0}
      note={left > 0 ? `${left} ${left === 1 ? "question" : "questions"} left` : "By continuing, you confirm these answers are true."}
      onContinue={async () => {
        await api("/registration/declarations", {
          method: "POST",
          body: {
            declarations: questions.map((q) => ({ questionKey: q.key, questionVersion: q.version, answer: answers[q.key] })),
          },
        });
        await reload();
        next();
      }}
    >
      {questions.map((q) => (
        <Panel key={q.key} style={styles.question}>
          <Text style={styles.strong}>{q.text}</Text>
          <View style={ui.row}>
            {[true, false].map((v) => {
              const on = answers[q.key] === v;
              return (
                <Pressable
                  key={String(v)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${v ? "Yes" : "No"}: ${q.text}`}
                  onPress={() => setAnswers((a) => ({ ...a, [q.key]: v }))}
                  style={[styles.answer, on && styles.answerOn]}
                >
                  <Text style={[styles.answerText, on && styles.answerTextOn]}>{v ? "Yes" : "No"}</Text>
                </Pressable>
              );
            })}
          </View>
        </Panel>
      ))}
    </StepFrame>
  );
}

/** 5. Licence, school or experience, by role. Students and assistants never see licence fields. */
function LicenceStep(props: StepProps) {
  const role = props.progress.worker.workerRole;
  if (isLicensed(role)) return <LicenceForm {...props} />;
  return role === "PHARMACY_STUDENT" ? <SchoolForm {...props} /> : <AssistantForm {...props} />;
}

function LicenceForm({ progress, save, next }: StepProps) {
  const w = progress.worker;
  const [number, setNumber] = useState(w.licenseNumber ?? "");
  const body = (w.province && O.LICENSING_BODIES[w.province]) || w.licensingBody || "";
  return (
    <StepFrame
      title="Your licence"
      sub="We check every licence against the provincial college register."
      disabled={!number.trim()}
      onContinue={async () => {
        await save({ licenseNumber: number.trim(), licensingBody: body, licensingBodyProvince: w.province ?? undefined });
        next();
      }}
    >
      <Panel>
        <Text style={styles.hint}>Licensing body, from your province</Text>
        <Text style={styles.strong}>{body || "Go back and choose your province"}</Text>
      </Panel>
      <Field label="Licence number" hint="As it appears on your college registration.">
        <Input value={number} onChangeText={setNumber} autoCapitalize="characters" autoCorrect={false} maxLength={120} />
      </Field>
    </StepFrame>
  );
}

function SchoolForm({ progress, save, next }: StepProps) {
  const w = progress.worker;
  const [school, setSchool] = useState(w.school ? [w.school] : []);
  const [program, setProgram] = useState(w.program ? [w.program] : []);
  const [year, setYear] = useState(w.graduationYear ? [String(w.graduationYear)] : []);
  return (
    <StepFrame
      title="Your school"
      sub="Accredited pharmacy programs across Canada."
      disabled={!school[0] || !program[0]}
      onContinue={async () => {
        await save({ school: school[0], program: program[0], graduationYear: year[0] ? Number(year[0]) : null });
        next();
      }}
    >
      <Group title="Program">
        <Options options={O.PHARMACY_PROGRAMS} value={program} onChange={setProgram} />
      </Group>
      <Group title="Expected graduation year (optional)">
        <Options options={O.GRADUATION_YEARS} value={year} onChange={setYear} />
      </Group>
      <Group title="School">
        <Options options={O.PHARMACY_SCHOOLS} value={school} onChange={setSchool} search="Search schools" />
      </Group>
    </StepFrame>
  );
}

function AssistantForm({ progress, save, next }: StepProps) {
  const years = progress.worker.yearsExperience;
  const saved = years == null ? undefined : O.EXPERIENCE_RANGES.find((r) => years < r.below)?.id;
  const [range, setRange] = useState(saved ? [saved] : []);
  return (
    <StepFrame
      title="Your experience"
      sub="How long have you worked in pharmacy?"
      disabled={range.length === 0}
      onContinue={async () => {
        // Same range as saved: keep the exact years given on step 10.
        const picked = O.EXPERIENCE_RANGES.find((r) => r.id === range[0]);
        await save(range[0] === saved ? {} : { yearsExperience: picked?.years });
        next();
      }}
    >
      <Options options={O.EXPERIENCE_RANGES} value={range} onChange={setRange} />
    </StepFrame>
  );
}

interface Prediction {
  placeId: string;
  description: string;
  mainText: string;
}
interface Place {
  addressLine1: string;
  city: string;
  province: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
}

/** 6. Suggestions while typing; typing it all by hand also works. */
function HomeAreaStep({ progress, save, next }: StepProps) {
  const w = progress.worker;
  const [street, setStreet] = useState(w.addressLine1 ?? "");
  const [city, setCity] = useState(w.city ?? "");
  const [postal, setPostal] = useState(w.postalCode ?? "");
  const [checked, setChecked] = useState(false);
  const badPostal = postal.trim() !== "" && !isPostalCode(postal);
  const [province, setProvince] = useState(w.state ?? w.province ?? "");
  const [point, setPoint] = useState<{ latitude: number | null; longitude: number | null }>({
    latitude: w.latitude,
    longitude: w.longitude,
  });
  const [found, setFound] = useState<Prediction[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const search = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  // A hand-typed address no longer matches the saved map point.
  const unpin = () => setPoint({ latitude: null, longitude: null });

  function type(v: string) {
    setStreet(v);
    unpin();
    clearTimeout(timer.current);
    const mine = ++search.current;
    if (v.trim().length < 3) return setFound([]);
    timer.current = setTimeout(async () => {
      try {
        const res = await api<{ predictions: Prediction[] }>(`/places/autocomplete?input=${encodeURIComponent(v)}`);
        if (mine === search.current) setFound(res.predictions.slice(0, 5));
      } catch {
        if (mine === search.current) setFound([]); // Suggestions are a convenience: typing still works.
      }
    }, 300);
  }

  async function pick(p: Prediction) {
    const mine = ++search.current;
    setFound([]);
    setStreet(p.mainText);
    try {
      const d = await api<Place>(`/places/details?place_id=${encodeURIComponent(p.placeId)}`);
      if (mine !== search.current) return;
      setStreet(d.addressLine1 || p.mainText);
      setCity(d.city);
      setPostal(d.postalCode);
      setProvince(d.province || province);
      setPoint({ latitude: d.latitude, longitude: d.longitude });
    } catch {
      /* The worker fills in the city by hand. */
    }
  }

  return (
    <StepFrame
      title="Your home area"
      sub="We use this to show how far each shift is."
      disabled={!city.trim()}
      onContinue={async () => {
        setChecked(true);
        if (badPostal) return;
        await save({
          addressLine1: street.trim(),
          city: city.trim(),
          state: province || undefined,
          postalCode: postal.trim().toUpperCase(),
          country: "CA",
          ...point,
        });
        next();
      }}
    >
      <Field label="Street address (optional)">
        <Input value={street} onChangeText={type} placeholder="Start typing your address" autoCorrect={false} maxLength={200} />
      </Field>
      {found.length > 0 ? (
        <View style={styles.found}>
          {found.map((p) => (
            <Pressable key={p.placeId} accessibilityRole="button" onPress={() => void pick(p)} style={styles.foundRow}>
              <Text style={ui.body}>{p.description}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field label="City">
        <Input
          value={city}
          onChangeText={(v) => {
            setCity(v);
            unpin();
          }}
          maxLength={120}
        />
      </Field>
      <Field label="Postal code (optional)" error={checked && badPostal ? POSTAL_CODE_ERROR : undefined}>
        <Input
          invalid={checked && badPostal}
          onBlur={() => setChecked(true)}
          value={postal}
          onChangeText={(v) => {
            setPostal(v);
            unpin();
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={10}
        />
      </Field>
    </StepFrame>
  );
}

/** 7 */
function SkillsStep({ progress, save, next }: StepProps) {
  const [value, setValue] = useState(progress.worker.skills);
  const go = async (data: Record<string, unknown>) => {
    await save(data);
    next();
  };
  return (
    <StepFrame title="Your skills" sub="Tap everything you're confident doing." onContinue={() => go({ skills: value })} onSkip={() => go({})}>
      <Options options={O.SKILLS} value={value} onChange={setValue} multi search="Search skills" />
    </StepFrame>
  );
}

/** 8 */
function SoftwareStep({ progress, save, next }: StepProps) {
  const [value, setValue] = useState(progress.worker.knownSoftware);
  const go = async (data: Record<string, unknown>) => {
    await save(data);
    next();
  };
  return (
    <StepFrame
      title="Which systems do you know?"
      sub="Tap every pharmacy system you can walk in and use."
      onContinue={() => go({ knownSoftware: value })}
      onSkip={() => go({})}
    >
      <Options options={O.SOFTWARE} value={value} onChange={setValue} multi search="Search software" />
    </StepFrame>
  );
}

/** 9 */
function LanguagesStep({ progress, save, next }: StepProps) {
  const [value, setValue] = useState(progress.worker.languages);
  const [other, setOther] = useState(progress.worker.languageOther ?? "");
  const go = async (data: Record<string, unknown>) => {
    await save(data);
    next();
  };
  return (
    <StepFrame
      title="Languages"
      sub="Tap every language you can serve patients in."
      onContinue={() =>
        go({ languages: value, ...(value.includes("OTHER") && other.trim() ? { languageOther: other.trim() } : {}) })
      }
      onSkip={() => go({})}
    >
      {value.includes("OTHER") ? (
        <Field label="Other language">
          <Input value={other} onChangeText={setOther} maxLength={200} />
        </Field>
      ) : null}
      <Options options={O.LANGUAGES} value={value} onChange={setValue} multi search="Search languages" />
    </StepFrame>
  );
}

const NO_EXPERIENCE = "STILL_IN_SCHOOL";
const wholeNumber = (v: string, max: number) => {
  const digits = v.replace(/\D/g, "");
  return digits === "" ? "" : String(Math.min(max, Number(digits)));
};

/** 10 */
function ExperienceStep({ progress, save, next }: StepProps) {
  const w = progress.worker;
  const [places, setPlaces] = useState(w.experiencePlaces);
  const [years, setYears] = useState(String(w.yearsExperience ?? ""));
  const [months, setMonths] = useState(String(w.monthsExperience ?? ""));
  const [workType, setWorkType] = useState(w.workType);

  // "Still in school / no experience" and real workplaces rule each other out.
  function changePlaces(ids: string[]) {
    const added = ids.find((id) => !places.includes(id));
    if (added === NO_EXPERIENCE) setPlaces([NO_EXPERIENCE]);
    else setPlaces(added ? ids.filter((id) => id !== NO_EXPERIENCE) : ids);
  }

  return (
    <StepFrame
      title="Your experience"
      sub="Where have you worked, and what are you looking for?"
      onContinue={async () => {
        await save({ experiencePlaces: places, yearsExperience: Number(years), monthsExperience: Number(months), workType });
        next();
      }}
    >
      <Group title="Where you've worked">
        <Options options={O.EXPERIENCE_PLACES} value={places} onChange={changePlaces} multi />
      </Group>
      <Group title="Time in pharmacy">
        <View style={styles.pair}>
          <View style={styles.flex}>
            <Field label="Years">
              <Input value={years} onChangeText={(v) => setYears(wholeNumber(v, 80))} keyboardType="number-pad" placeholder="0" accessibilityLabel="Years" />
            </Field>
          </View>
          <View style={styles.flex}>
            <Field label="Months">
              <Input value={months} onChangeText={(v) => setMonths(wholeNumber(v, 11))} keyboardType="number-pad" placeholder="0" accessibilityLabel="Months" />
            </Field>
          </View>
        </View>
      </Group>
      <Group title="Work you want">
        <Options options={O.WORK_TYPES} value={workType} onChange={setWorkType} multi />
      </Group>
    </StepFrame>
  );
}

/** 11 */
function AvailabilityStep({ progress, save, next }: StepProps) {
  const w = progress.worker;
  const [days, setDays] = useState(w.availabilityDays);
  const [times, setTimes] = useState(w.availabilityTimes);
  const [distance, setDistance] = useState(w.travelDistanceKm ? [String(w.travelDistanceKm)] : []);
  const go = async (data: Record<string, unknown>) => {
    await save(data);
    next();
  };
  return (
    <StepFrame
      title="Availability and travel"
      sub="When you can usually work, and how far you'll go."
      onContinue={() =>
        go({ availabilityDays: days, availabilityTimes: times, travelDistanceKm: distance[0] ? Number(distance[0]) : null })
      }
      onSkip={() => go({})}
    >
      <Group title="Days">
        <Options options={O.DAYS} value={days} onChange={setDays} multi />
      </Group>
      <Group title="Times">
        <Options options={O.TIME_SLOTS} value={times} onChange={setTimes} multi />
      </Group>
      <Group title="Travel distance">
        <Options options={O.TRAVEL_DISTANCES} value={distance} onChange={setDistance} />
      </Group>
    </StepFrame>
  );
}

/** 12. The server owns the consent wording and stores exactly what was agreed to. */
function ContactStep({ progress, save, next }: StepProps) {
  const w = progress.worker;
  const [phone, setPhone] = useState(formatPhone(w.phone ?? ""));
  const [sms, setSms] = useState(w.smsConsent);
  const [email, setEmail] = useState(w.emailConsent);
  const [wording, setWording] = useState<ConsentWording | null>(null);
  const [failed, setFailed] = useState(false);
  const digits = phone.replace(/\D/g, "");

  useEffect(() => {
    let active = true;
    api<{ wording: ConsentWording }>("/consent/wording")
      .then((r) => active && setWording(r.wording))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  return (
    <StepFrame
      title="Mobile number and alerts"
      sub="So pharmacies and our team can reach you about shifts."
      disabled={digits.length !== 10}
      onContinue={async () => {
        await save({
          phone: `+1${digits}`,
          // Without the wording on screen, nobody agreed to anything new.
          ...(wording ? { smsConsent: sms, emailConsent: email, consentVersion: wording.version } : {}),
        });
        next();
      }}
    >
      <Field label="Canadian mobile number">
        <Input
          value={phone}
          onChangeText={(v) => setPhone(formatPhone(v))}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          placeholder="(416) 555-0123"
        />
      </Field>
      {wording ? (
        <>
          <Panel style={styles.question}>
            <Text style={styles.strong}>{wording.smsTitle}</Text>
            <Text style={styles.hint}>{wording.smsIntro}</Text>
            <CheckRow checked={sms} onPress={() => setSms((v) => !v)} label={wording.sms} />
            <Text style={styles.hint}>{wording.smsFrequency}</Text>
          </Panel>
          <Panel style={styles.question}>
            <Text style={styles.strong}>{wording.emailTitle}</Text>
            <CheckRow checked={email} onPress={() => setEmail((v) => !v)} label={wording.email} />
          </Panel>
          <Text style={styles.hint}>{wording.sender}</Text>
        </>
      ) : (
        <Text style={styles.hint}>
          {failed ? "We couldn't load the alert choices. You can set them later in your profile." : "Loading alert choices…"}
        </Text>
      )}
    </StepFrame>
  );
}

/** The web wizard's 14 steps, in its order. */
export const STEPS: Array<{ name: string; Step: ComponentType<StepProps> }> = [
  { name: "Email", Step: EmailStep },
  { name: "Province", Step: ProvinceStep },
  { name: "Role", Step: RoleStep },
  { name: "Legal", Step: LegalStep },
  { name: "Background", Step: LicenceStep },
  { name: "Home area", Step: HomeAreaStep },
  { name: "Skills", Step: SkillsStep },
  { name: "Software", Step: SoftwareStep },
  { name: "Languages", Step: LanguagesStep },
  { name: "Experience", Step: ExperienceStep },
  { name: "Availability", Step: AvailabilityStep },
  { name: "Contact", Step: ContactStep },
  { name: "Documents", Step: DocumentsStep },
  { name: "Review", Step: ReviewStep },
];

/** Steps a worker can still change after their registration is verified. */
export const EDITABLE: Record<string, number> = {
  home: 6,
  skills: 7,
  software: 8,
  languages: 9,
  experience: 10,
  availability: 11,
  contact: 12,
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: "700", color: colors.ink },
  hint: { fontSize: 13.5, lineHeight: 19, color: colors.muted },
  code: { fontSize: 26, letterSpacing: 10, textAlign: "center" },
  textButton: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  card: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, padding: 16, gap: 2 },
  cardOn: { borderColor: colors.blue, backgroundColor: colors.blueTint },
  question: { gap: 12 },
  answer: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  answerOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  answerText: { fontSize: 15.5, fontWeight: "700", color: colors.ink },
  answerTextOn: { fontWeight: "700", color: colors.white },
  found: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, overflow: "hidden" },
  foundRow: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
  pair: { flexDirection: "row", gap: 12 },
});
