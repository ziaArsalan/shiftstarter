import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { Badge } from "../components/kit";
import { Text } from "../components/Text";
import { toLocalDateInput } from "../lib/marketplace";
import { colors } from "../theme/colors";

export type DayMark = "booked" | "applied" | "completed";

const monthName = new Intl.DateTimeFormat("en-CA", { month: "long", year: "numeric" });
const fullDay = new Intl.DateTimeFormat("en-CA", { weekday: "long", month: "long", day: "numeric" });
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/** A whole month. `marks` is keyed by local day ("2027-01-09"). Tapping a day filters the list below. */
export function MonthCalendar({
  marks,
  selected,
  onSelect,
}: {
  marks: ReadonlyMap<string, DayMark>;
  selected: string | null;
  onSelect: (day: string | null) => void;
}) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const year = month.getFullYear();
  const m = month.getMonth();
  const days = new Date(year, m + 1, 0).getDate();
  const cells: Array<Date | null> = [
    ...Array.from({ length: month.getDay() }, () => null),
    ...Array.from({ length: days }, (_, i) => new Date(year, m, i + 1)),
  ];
  while (cells.length % 7) cells.push(null);
  const today = toLocalDateInput(new Date());
  const prefix = toLocalDateInput(month).slice(0, 7);
  const booked = [...marks].filter(([day, mark]) => mark === "booked" && day.startsWith(prefix)).length;

  const move = (by: number) => {
    onSelect(null);
    setMonth(new Date(year, m + by, 1));
  };

  return (
    <View style={styles.gap}>
      <View style={styles.head}>
        <Text style={styles.month} accessibilityRole="header">
          {monthName.format(month)}
        </Text>
        <Arrow label="Previous month" onPress={() => move(-1)} icon={ChevronLeft} />
        <Arrow label="Next month" onPress={() => move(1)} icon={ChevronRight} />
      </View>
      {booked > 0 ? <Badge label={`${booked} ${booked === 1 ? "day" : "days"} booked`} tone="blue" /> : null}
      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={styles.week}>
          {cells.slice(w * 7, w * 7 + 7).map((date, i) => {
            if (!date) return <View key={i} style={styles.cell} />;
            const key = toLocalDateInput(date);
            const mark = marks.get(key);
            const isToday = key === today;
            const isSelected = key === selected;
            const dark = mark === "booked" || (isToday && !mark);
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={[fullDay.format(date), isToday && "today", mark].filter(Boolean).join(", ")}
                accessibilityState={{ selected: isSelected, disabled: !mark }}
                disabled={!mark}
                onPress={() => onSelect(isSelected ? null : key)}
                style={styles.cell}
              >
                <View
                  style={[
                    styles.day,
                    mark ? styles[mark] : isToday ? styles.today : null,
                    mark && isToday ? styles.todayRing : null,
                    isSelected ? styles.selected : null,
                  ]}
                >
                  <Text fixed style={[styles.number, dark && styles.numberLight, mark === "completed" && styles.numberMuted]}>
                    {date.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={styles.legend}>
        <Key label="Booked" style={styles.booked} />
        <Key label="Applied" style={styles.applied} />
        <Key label="Completed" style={styles.completed} />
        <Key label="Today" style={styles.today} />
      </View>
    </View>
  );
}

function Arrow({ label, onPress, icon: Icon }: { label: string; onPress: () => void; icon: typeof ChevronLeft }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.arrow}>
      <Icon size={22} color={colors.ink} />
    </Pressable>
  );
}

function Key({ label, style }: { label: string; style: object }) {
  return (
    <View style={styles.key}>
      <View style={[styles.dot, style]} />
      <Text style={styles.keyText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  month: { flex: 1, fontSize: 19, fontWeight: "800", color: colors.ink },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", fontSize: 13, fontWeight: "700", color: colors.muted, paddingVertical: 4 },
  cell: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center" },
  day: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  booked: { backgroundColor: colors.blue, borderColor: colors.blue },
  applied: { backgroundColor: colors.gold, borderColor: colors.gold },
  completed: { backgroundColor: colors.white, borderColor: colors.gray[300] },
  today: { backgroundColor: colors.ink, borderColor: colors.ink },
  todayRing: { borderColor: colors.ink, borderWidth: 3 },
  selected: { transform: [{ scale: 1.12 }], borderColor: colors.ink, borderWidth: 3 },
  number: { fontSize: 15, fontWeight: "700", color: colors.ink },
  numberLight: { color: colors.white },
  numberMuted: { color: colors.muted },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 6, marginTop: 6 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  keyText: { fontSize: 13, fontWeight: "600", color: colors.ink },
});
