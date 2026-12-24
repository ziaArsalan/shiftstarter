import { useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { Calendar, FileText } from "lucide-react-native";
import { Banner, EmptyPanel, Heading, PageTitle, ShiftCard, SkeletonCards } from "../../../../src/components/kit";
import { Button, ErrorBanner } from "../../../../src/components/ui";
import { WorkerScreen } from "../../../../src/components/WorkerScreen";
import { useWorkerData } from "../../../../src/contexts/WorkerDataContext";
import { BookedCard } from "../../../../src/features/BookedCard";
import { MonthCalendar, type DayMark } from "../../../../src/features/MonthCalendar";
import { formatDate, toLocalDateInput, type Booking } from "../../../../src/lib/marketplace";

const dayOf = (iso: string) => toLocalDateInput(new Date(iso));
const isActive = (b: Booking) => b.status === "CONFIRMED" || b.status === "CHECKED_IN";

/** Mockup 14. Left out: the same-day toggle and quiet hours, which have no stored setting yet. */
export default function ScheduleScreen() {
  const router = useRouter();
  const { applications, bookings, loading, error } = useWorkerData();
  const [day, setDay] = useState<string | null>(null);

  const pending = useMemo(() => applications.filter((a) => a.status === "PENDING"), [applications]);
  const offers = pending.filter(
    (a) => a.latestChangeRequest?.status === "OPEN" && a.latestChangeRequest.proposedBy === "ORGANIZATION",
  ).length;

  const marks = useMemo(() => {
    const map = new Map<string, DayMark>();
    // Later ones win, so a booked day always shows as booked.
    for (const b of bookings) if (b.status === "COMPLETED") map.set(dayOf(b.agreedStartAt), "completed");
    for (const a of pending) map.set(dayOf(a.shift.startAt), "applied");
    for (const b of bookings) if (isActive(b)) map.set(dayOf(b.agreedStartAt), "booked");
    return map;
  }, [bookings, pending]);

  const upcoming = bookings.filter(isActive).sort((a, b) => a.agreedStartAt.localeCompare(b.agreedStartAt));
  const onDay = day ? bookings.filter((b) => dayOf(b.agreedStartAt) === day && b.status !== "CANCELLED") : [];
  const appliedOnDay = day ? pending.filter((a) => dayOf(a.shift.startAt) === day) : [];
  const recent = bookings.filter((b) => !isActive(b)).slice(0, 3);

  return (
    <WorkerScreen back={false}>
      <PageTitle title="Schedule" />
      <MonthCalendar marks={marks} selected={day} onSelect={setDay} />
      {error ? <ErrorBanner message={error} /> : null}
      {loading ? (
        <SkeletonCards />
      ) : day ? (
        <>
          <Heading action={{ label: "Show all", onPress: () => setDay(null) }}>{formatDate(`${day}T12:00:00`)}</Heading>
          {onDay.map((b) => (
            <BookedCard key={b.id} b={b} />
          ))}
          {appliedOnDay.length > 0 ? <Heading>Applied, not booked yet</Heading> : null}
          {appliedOnDay.map((a) => (
            <ShiftCard
              key={a.id}
              shift={a.shift}
              onPress={() => router.push({ pathname: "/(worker)/application/[id]", params: { id: a.id } })}
            />
          ))}
        </>
      ) : (
        <>
          <Heading>Coming up</Heading>
          {upcoming.length > 0 ? (
            upcoming.map((b) => <BookedCard key={b.id} b={b} />)
          ) : error ? null : (
            <EmptyPanel icon={Calendar} title="Nothing booked" text="When a pharmacy confirms you, the shift shows here.">
              <Button title="Find a shift" variant="secondary" onPress={() => router.navigate("/(worker)/(tabs)/shifts/find")} />
            </EmptyPanel>
          )}
          <Banner
            tone={offers > 0 ? "gold" : "blue"}
            icon={FileText}
            title="My applications"
            onPress={() => router.navigate("/(worker)/(tabs)/schedule/applications")}
          >
            {offers > 0
              ? `${offers} counter offer${offers === 1 ? " needs" : "s need"} your answer.`
              : pending.length > 0
                ? `${pending.length} waiting for a pharmacy.`
                : "See every application and its outcome."}
          </Banner>
          {recent.length > 0 ? (
            <Heading action={{ label: "Completed shifts", onPress: () => router.push("/(worker)/history") }}>Past</Heading>
          ) : null}
          {recent.map((b) => (
            <BookedCard key={b.id} b={b} />
          ))}
        </>
      )}
    </WorkerScreen>
  );
}
