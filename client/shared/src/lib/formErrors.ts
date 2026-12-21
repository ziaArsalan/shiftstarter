import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError, type ApiErrorDetail } from "./api";

/** "addressLine1" -> "Address line 1", "worker.fullName" -> "Worker full name". */
export function humanizePath(path: string): string {
  const words = path
    .split(".")
    .filter((seg) => !/^\d+$/.test(seg))
    .join(" ")
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

/** Plain-words list for details that are not shown next to a field. */
function describeUnmatched(details: ApiErrorDetail[]): string {
  const lines = details.map((d) => {
    const label = humanizePath(d.path);
    return label ? `${label}: ${d.message}` : d.message;
  });
  return lines.length === 1
    ? `Please fix this: ${lines[0]}.`
    : `Please fix the following: ${lines.join("; ")}.`;
}

/**
 * Map a server VALIDATION_ERROR's `details[].path` onto react-hook-form fields via
 * `setError`, so each message shows under its own input.
 *
 * A detail matches when its full dotted path, or its first segment, is in
 * `knownFields`. Returns a banner message for whatever could not be shown on a field
 * (unmatched paths listed in plain words), the error message for non-validation
 * errors, or `null` when every problem was placed on a field.
 */
export function applyApiError<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  knownFields: ReadonlyArray<keyof T>,
): string | null {
  if (!(err instanceof ApiError)) return "Something went wrong. Please try again.";
  if (err.code !== "VALIDATION_ERROR" || err.details.length === 0) return err.message;

  const known = new Set<string>(knownFields.map(String));
  const unmatched: ApiErrorDetail[] = [];
  const placed = new Set<string>();

  for (const detail of err.details) {
    const head = detail.path.split(".")[0] ?? "";
    const field = known.has(detail.path) ? detail.path : known.has(head) ? head : null;
    if (!field) {
      unmatched.push(detail);
      continue;
    }
    // Keep the first message per field (Zod reports the most basic problem first).
    if (placed.has(field)) continue;
    placed.add(field);
    setError(field as Path<T>, { type: "server", message: detail.message });
  }

  return unmatched.length ? describeUnmatched(unmatched) : null;
}
