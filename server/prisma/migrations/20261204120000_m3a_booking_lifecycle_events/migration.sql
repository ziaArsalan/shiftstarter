-- M3a Phase A3 — booking lifecycle timeline events (additive only).
--
-- The A2 migration added BOOKING_CANCELLED but no event types for the other
-- booking transitions. Every booking transition must write a ShiftEvent row
-- (plan item 14), so add the two missing values. Enum ADD VALUE is additive and
-- non-destructive; no existing rows are touched.

ALTER TYPE "ShiftEventType" ADD VALUE IF NOT EXISTS 'BOOKING_CHECKED_IN';
ALTER TYPE "ShiftEventType" ADD VALUE IF NOT EXISTS 'BOOKING_COMPLETED';
