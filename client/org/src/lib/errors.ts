import { ApiError } from "@shared/lib/api";
import { humanizePath } from "@shared/lib/formErrors";

/** One plain-words line for an API failure (validation details included). */
export function apiErrorText(err: unknown): string {
  if (!(err instanceof ApiError)) return "Something went wrong. Please try again.";
  if (err.code === "VALIDATION_ERROR" && err.details.length > 0) {
    const lines = err.details.map((d) => {
      const label = humanizePath(d.path.replace(/^changes\./, ""));
      return label ? `${label}: ${d.message}` : d.message;
    });
    return lines.join(" · ");
  }
  return err.message;
}
