#!/usr/bin/env bash
# Runs the payment flow against the real Stripe in TEST mode (npm run test:stripe).
# The key is typed hidden, kept in memory only, and never saved or printed.
# Needs a local Postgres with the migrations applied: TEST_DATABASE_URL (default as in tests/setup/localDb.ts).
set -euo pipefail
cd "$(dirname "$0")/.."
read -rsp "Stripe TEST secret key, sk_test_... (nothing shows as you paste): " KEY; echo
case "$KEY" in
  sk_test_*|rk_test_*) ;;
  *) echo "That is not a Stripe test secret key. Nothing was run."; exit 1 ;;
esac
# The result is also saved (never the key), so it survives a closed terminal.
LOG="${TMPDIR:-/tmp}/shiftstarter-stripe-test.log"
while true; do
  echo "Running. This can take a few minutes. Result file: $LOG"
  STATUS=0
  STRIPE_SANDBOX_KEY="$KEY" npx vitest run tests/stripe/ --reporter=verbose 2>&1 | sed -E 's/(sk|rk)_test_[A-Za-z0-9_*]+/[key hidden]/g' | tee "$LOG" || STATUS=$?
  [ "$STATUS" -eq 0 ] && exit 0
  # The key stays in this window's memory only, until the window is closed.
  read -rp "Not passed yet. Press Enter to run it again with the same key, or Ctrl+C to stop: " || exit "$STATUS"
done
