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
STRIPE_SANDBOX_KEY="$KEY" npx vitest run tests/stripe --reporter=verbose
