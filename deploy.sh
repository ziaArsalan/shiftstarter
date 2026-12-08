#!/usr/bin/env bash
#: deploy.sh — build and deploy the ShiftStarter static web apps to the dev VPS.
#:
#: Usage:
#:   ./deploy.sh --app org --dry-run     build, inspect the server read-only, show what would change
#:   ./deploy.sh --app org               deploy client/org (asks for confirmation)
#:   ./deploy.sh --app admin|all         also client/super-admin (needs ADMIN_DOMAIN, see below)
#:
#: Options:
#:   --app org|admin|all   which web app(s) to deploy (required)
#:   --dry-run             no remote changes: local build + read-only server checks + rsync diff
#:   --allow-dirty         deploy even if the git tree has uncommitted/untracked changes
#:   --skip-build          reuse existing dist/ (only if this script built it from the current commit)
#:   --yes                 skip the interactive confirmation
#:   -h, --help            show this help
#:
#: What it does (web apps only — the API, database and .env files are never touched):
#:   1. Local checks: clean tree, Node >= 22, dependencies installed, SSH key present.
#:   2. Build with the documented commands (`npm --prefix client/<app> run build`), stamp
#:      dist/version.json with the commit, and check the bundle points at EXPECTED_API_ORIGIN.
#:   3. Server checks (read-only): find the nginx `root` that serves each app's domain.
#:      If a domain has no nginx site, stop and print the setup that is missing.
#:   4. Upload to a staging folder, copy the live folder to
#:      $BACKUP_BASE/<UTC timestamp>/<app>, then swap the new build in.
#:   5. Verify: deployed commit, nginx config/service, ports 443 and API, pm2 process, and the
#:      public URLs. Exit 3 means "files were replaced but a check failed".
#:
#: Build-time values: Vite bakes VITE_API_URL / VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY into
#: the bundle from each app's local .env. If your local .env is for local development, pass the
#: server's values for this run instead (they override .env, which is not modified):
#:   VITE_API_URL=https://dev.api.shiftstarter.ca/api/v1 VITE_SUPABASE_URL=... \
#:   VITE_SUPABASE_ANON_KEY=... ./deploy.sh --app org
#:
#: Settings (environment variables, defaults in brackets):
#:   DEPLOY_SSH_KEY [~/.ssh/all.servers]   DEPLOY_SSH_TARGET [root@165.22.161.138]
#:   ORG_DOMAIN [dev.shiftstarter.ca]      ADMIN_DOMAIN [none — the server has no admin site yet]
#:   API_DOMAIN [dev.api.shiftstarter.ca]  API_PORT [4000]   PM2_APP [shiftstarter-api]
#:   EXPECTED_API_ORIGIN [https://$API_DOMAIN]   BACKUP_BASE [/var/www/shiftstarter-backups]
#:
#: If the key has a passphrase, load it first: ssh-add --apple-use-keychain ~/.ssh/all.servers

set -euo pipefail

SSH_KEY="${DEPLOY_SSH_KEY:-$HOME/.ssh/all.servers}"
SSH_TARGET="${DEPLOY_SSH_TARGET:-root@165.22.161.138}"
ORG_DOMAIN="${ORG_DOMAIN:-dev.shiftstarter.ca}"
ADMIN_DOMAIN="${ADMIN_DOMAIN:-}"
API_DOMAIN="${API_DOMAIN:-dev.api.shiftstarter.ca}"
API_PORT="${API_PORT:-4000}"
PM2_APP="${PM2_APP:-shiftstarter-api}"
EXPECTED_API_ORIGIN="${EXPECTED_API_ORIGIN:-https://$API_DOMAIN}"
BACKUP_BASE="${BACKUP_BASE:-/var/www/shiftstarter-backups}"
WWW_BASE="/var/www"   # deploy targets must live under this folder

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TS="$(date -u +%Y%m%d%H%M%S)"

APP_ARG="" DRY_RUN=0 ALLOW_DIRTY=0 SKIP_BUILD=0 ASSUME_YES=0
PENDING_STAGES=""   # remote staging folders uploaded but not yet swapped in
REPLACED=0          # set once any live folder has been replaced

say()  { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
die()  { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
usage() { grep '^#:' "$0" | sed 's/^#: \{0,1\}//'; }

while [ $# -gt 0 ]; do
  case "$1" in
    --app)         [ $# -ge 2 ] || { usage >&2; exit 2; }; APP_ARG="$2"; shift ;;
    --app=*)       APP_ARG="${1#--app=}" ;;
    --dry-run)     DRY_RUN=1 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    --skip-build)  SKIP_BUILD=1 ;;
    --yes)         ASSUME_YES=1 ;;
    -h|--help)     usage; exit 0 ;;
    *)             printf 'Unknown option: %s\n\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

case "$APP_ARG" in
  org)   APPS="org" ;;
  admin) APPS="admin" ;;
  all)   APPS="org admin" ;;
  *)     printf 'Missing or invalid --app (org, admin or all).\n\n' >&2; usage >&2; exit 2 ;;
esac

app_dir()    { case "$1" in org) echo "client/org" ;; admin) echo "client/super-admin" ;; esac; }
app_domain() { case "$1" in org) echo "$ORG_DOMAIN" ;; admin) echo "$ADMIN_DOMAIN" ;; esac; }
app_root()   { local v="ROOT_$1"; echo "${!v}"; }

SSH_OPTS=(-i "$SSH_KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15)

# remote <script> [KEY=VALUE ...] — run a bash script on the server with the given variables.
remote() {
  local script="$1" envs="" kv
  shift
  for kv in "$@"; do envs="$envs$(printf '%q' "$kv") "; done
  ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "env ${envs}bash -s" <<<"$script"
}

cleanup() {
  local code=$?
  if [ -n "$PENDING_STAGES" ]; then
    say "Removing unused staging folder(s) on the server..."
    # shellcheck disable=SC2086
    remote 'for s in $STAGES; do case "$s" in /var/www/*.incoming-[0-9]*) rm -rf -- "$s" ;; esac; done' \
      "STAGES=$PENDING_STAGES" || say "WARNING: could not remove:$PENDING_STAGES"
  fi
  if [ "$code" -ne 0 ] && [ "$DRY_RUN" -eq 0 ]; then
    if [ "$REPLACED" -eq 1 ]; then
      printf '\nDEPLOY INCOMPLETE (exit %s): live files were replaced, see the messages above.\n' "$code" >&2
    else
      printf '\nNOT DEPLOYED (exit %s): the live site was not changed.\n' "$code" >&2
    fi
  fi
}
trap cleanup EXIT

# ---------------------------------------------------------------- 1. local checks
step "Local checks"
cd "$REPO_ROOT"
for tool in git node npm ssh rsync curl; do
  command -v "$tool" >/dev/null || die "'$tool' is not installed or not on PATH."
done
[ -f "$SSH_KEY" ] || die "SSH key not found: $SSH_KEY (set DEPLOY_SSH_KEY to use another key)."

COMMIT="$(git rev-parse HEAD)"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
DIRTY=false
if [ -n "$(git status --porcelain)" ]; then
  DIRTY=true
  if [ "$ALLOW_DIRTY" -ne 1 ]; then
    git status --short >&2
    die "The git tree has uncommitted or untracked changes (listed above). Commit them, or pass --allow-dirty to deploy anyway."
  fi
  say "WARNING: deploying from a dirty tree (--allow-dirty); the build may not match commit ${COMMIT:0:7}."
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || die "Node >= 22 is required (found $(node -v))."

for app in $APPS; do
  dir="$(app_dir "$app")"
  [ -d "$dir/node_modules" ] && [ -d client/shared/node_modules ] \
    || die "Dependencies are missing for $dir. Run: npm run install:all"
done
say "Commit ${COMMIT:0:7} on $BRANCH (dirty: $DIRTY) · apps: $APPS · server: $SSH_TARGET"

# ---------------------------------------------------------------- 2. build
for app in $APPS; do
  dir="$(app_dir "$app")"
  dist="$dir/dist"
  stamp="\"commit\":\"$COMMIT\",\"dirty\":$DIRTY"
  if [ "$SKIP_BUILD" -eq 1 ]; then
    step "Reusing existing build: $dist"
    grep -qF "$stamp" "$dist/version.json" 2>/dev/null \
      || die "$dist was not built by this script from the current commit and tree state. Run again without --skip-build."
  else
    step "Building $app: npm --prefix $dir run build"
    npm --prefix "$dir" run build
    printf '{"app":"%s",%s,"branch":"%s","builtAt":"%s"}\n' "$app" "$stamp" "$BRANCH" "$TS" >"$dist/version.json"
  fi
  [ -f "$dist/index.html" ] && [ -d "$dist/assets" ] || die "$dist does not look like a Vite build (no index.html or assets/)."
  grep -rqF -- "$EXPECTED_API_ORIGIN" "$dist/assets" || die "The $app bundle does not call $EXPECTED_API_ORIGIN.
It was built with a different VITE_API_URL (probably the local-development value in $dir/.env).
Pass the server's values for this run — see the 'Build-time values' note in: ./deploy.sh --help"
  say "Build OK: $dist calls $EXPECTED_API_ORIGIN"
done

# ---------------------------------------------------------------- 3. server checks (read-only)
# Prints ROOT=<nginx root serving $DOMAIN> and CURRENT=<deployed commit>; exit 20 = no nginx site.
read -r -d '' PREFLIGHT <<'REMOTE' || true
set -euo pipefail
for t in nginx rsync; do command -v "$t" >/dev/null || { echo "MISSING_TOOL: $t is not installed on the server"; exit 21; }; done
roots="$(nginx -T 2>/dev/null | awk -v d="$DOMAIN" '
  /^# configuration file / { depth = 0; insrv = 0 }
  { line = $0; sub(/#.*/, "", line) }
  !insrv && line ~ /^[ \t]*server[ \t]*\{/ { insrv = 1; base = depth; names = ""; root = "" }
  insrv && depth == base + 1 && line ~ /^[ \t]*server_name[ \t]/ { names = names " " line }
  insrv && depth == base + 1 && line ~ /^[ \t]*root[ \t]/ {
    root = line; sub(/^[ \t]*root[ \t]+/, "", root); sub(/[ \t]*;.*/, "", root) }
  { depth += gsub(/\{/, "{", line) - gsub(/\}/, "}", line)
    if (insrv && depth <= base) {
      n = split(names, a, /[ \t;]+/)
      for (i = 1; i <= n; i++) if (a[i] == d && root != "") print root
      insrv = 0 } }' | sort -u)"
[ -n "$roots" ] || { echo "NO_SITE: nginx has no server block with a root for $DOMAIN"; exit 20; }
[ "$(printf '%s\n' "$roots" | wc -l)" -eq 1 ] || { echo "AMBIGUOUS: several nginx roots for $DOMAIN:"; echo "$roots"; exit 22; }
root="$roots"
[ -f "$root/index.html" ] || { echo "BAD_ROOT: $root has no index.html (not an existing static build)"; exit 23; }
for f in package.json .env .git server node_modules; do
  [ ! -e "$root/$f" ] || { echo "BAD_ROOT: $root contains $f — it is not a build-only folder; refusing to replace it"; exit 23; }
done
free_mb="$(df -Pm "$root" | awk 'NR==2 {print $4}')"
[ "$free_mb" -ge 500 ] || { echo "LOW_DISK: only ${free_mb} MB free on the server"; exit 24; }
echo "ROOT=$root"
echo "CURRENT=$(sed -n 's/.*"commit":"\([0-9a-f]*\)".*/\1/p' "$root/version.json" 2>/dev/null | head -1)"
REMOTE

step "Server checks (read-only)"
remote 'echo connected >/dev/null' || die "Cannot connect to $SSH_TARGET with $SSH_KEY.
If the key has a passphrase, load it first: ssh-add --apple-use-keychain $SSH_KEY"

for app in $APPS; do
  domain="$(app_domain "$app")"
  if [ -z "$domain" ]; then
    die "The server has no site for the super-admin app, so it cannot be deployed yet.
Required on $SSH_TARGET before '--app $APP_ARG' can work:
  1. DNS: an A record for the admin domain (e.g. dev.admin.shiftstarter.ca) pointing at the server.
  2. A folder for the build:  mkdir -p /var/www/shiftstarter-admin/dist
     with a placeholder:      echo placeholder > /var/www/shiftstarter-admin/dist/index.html
  3. An nginx site /etc/nginx/conf.d/<admin-domain>.conf, copied from dev.shiftstarter.ca.conf with
     server_name <admin-domain>; and root /var/www/shiftstarter-admin/dist;
     then:  nginx -t && systemctl reload nginx && certbot --nginx -d <admin-domain>
  4. Add https://<admin-domain> to CLIENT_ORIGIN in the API's .env and restart it (CORS).
Then run:  ADMIN_DOMAIN=<admin-domain> ./deploy.sh --app $APP_ARG
To deploy only the main app now:  ./deploy.sh --app org"
  fi
  out="$(remote "$PREFLIGHT" "DOMAIN=$domain")" || {
    printf '%s\n' "$out" >&2
    die "Server check failed for $app ($domain). The server needs an nginx server block for $domain
whose 'root' is an existing build-only folder under $WWW_BASE (index.html inside, no source or .env)."
  }
  root="$(printf '%s\n' "$out" | sed -n 's/^ROOT=//p')"
  current="$(printf '%s\n' "$out" | sed -n 's/^CURRENT=//p')"
  [[ "$root" =~ ^$WWW_BASE/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$ ]] && [[ "$root" != *..* ]] \
    || die "Refusing to deploy $app: nginx root '$root' is not a sub-folder at least two levels under $WWW_BASE."
  printf -v "ROOT_$app" '%s' "$root"
  say "$app: https://$domain is served from $root (deployed commit: ${current:-unknown})"
done
if [ "$APPS" = "org admin" ] && [ "$(app_root org)" = "$(app_root admin)" ]; then
  die "Both apps resolve to the same folder $(app_root org); they need separate nginx roots."
fi

RSYNC_SSH="ssh $(printf '%q ' "${SSH_OPTS[@]}")"

# ---------------------------------------------------------------- dry run stops here
if [ "$DRY_RUN" -eq 1 ]; then
  for app in $APPS; do
    root="$(app_root "$app")"
    step "Dry run — file changes for $app ($(app_dir "$app")/dist -> $root)"
    rsync -rlcvn --delete -e "$RSYNC_SSH" "$(app_dir "$app")/dist/" "$SSH_TARGET:$root/"
    say "A real run would: upload to $root.incoming-$TS, copy $root to $BACKUP_BASE/$TS/$app,"
    say "swap the new build in, then verify commit ${COMMIT:0:7}, nginx, ports and https://$(app_domain "$app")/."
  done
  printf '\nDRY RUN COMPLETE — nothing was changed on the server.\n'
  exit 0
fi

# ---------------------------------------------------------------- confirmation
if [ "$ASSUME_YES" -ne 1 ]; then
  [ -t 0 ] || die "Not running in a terminal, so confirmation is impossible. Pass --yes to deploy without asking."
  printf '\nDeploy commit %s (dirty: %s) to:\n' "${COMMIT:0:7}" "$DIRTY"
  for app in $APPS; do say "  $app -> $SSH_TARGET:$(app_root "$app")  (https://$(app_domain "$app"))"; done
  printf 'Type "deploy" to continue: '
  read -r answer
  [ "$answer" = "deploy" ] || die "Cancelled."
fi

# ---------------------------------------------------------------- 4. upload, back up, swap
read -r -d '' ACTIVATE <<'REMOTE' || true
set -euo pipefail
[ -f "$STAGE/index.html" ] || { echo "upload incomplete: $STAGE/index.html is missing"; exit 30; }
[ -f "$ROOT/index.html" ]  || { echo "live folder $ROOT changed since the checks"; exit 31; }
chown -R --reference="$ROOT" "$STAGE"
chmod -R u=rwX,go=rX "$STAGE"
mkdir -p "$BACKUP_DIR"
[ ! -e "$BACKUP_DIR/$APP" ] || { echo "backup $BACKUP_DIR/$APP already exists"; exit 32; }
cp -a "$ROOT" "$BACKUP_DIR/$APP"
[ "$(find "$ROOT" -type f | wc -l)" -eq "$(find "$BACKUP_DIR/$APP" -type f | wc -l)" ] \
  || { echo "backup is incomplete; live folder left untouched"; exit 33; }
echo "BACKUP_OK $BACKUP_DIR/$APP"
old="$ROOT.outgoing-$TS"
mv "$ROOT" "$old"
if ! mv "$STAGE" "$ROOT"; then
  mv "$old" "$ROOT"
  echo "swap failed; the previous build was put back"; exit 34
fi
rm -rf -- "$old"
echo "$TS app=$APP commit=$COMMIT dirty=$DIRTY root=$ROOT backup=$BACKUP_DIR/$APP" >>"$BACKUP_BASE/deploy.log"
echo "SWAPPED $ROOT"
REMOTE

for app in $APPS; do
  root="$(app_root "$app")"
  stage="$root.incoming-$TS"
  step "Deploying $app -> $root"
  PENDING_STAGES="$PENDING_STAGES $stage"
  rsync -rltz --delete -e "$RSYNC_SSH" "$(app_dir "$app")/dist/" "$SSH_TARGET:$stage/"
  remote "$ACTIVATE" "APP=$app" "ROOT=$root" "STAGE=$stage" "TS=$TS" "COMMIT=$COMMIT" "DIRTY=$DIRTY" \
    "BACKUP_BASE=$BACKUP_BASE" "BACKUP_DIR=$BACKUP_BASE/$TS" \
    || die "Deploying $app failed on the server (message above). Its live folder was not replaced."
  PENDING_STAGES="${PENDING_STAGES% $stage}"
  REPLACED=1
done

# ---------------------------------------------------------------- 5. verify
read -r -d '' VERIFY <<'REMOTE' || true
set -uo pipefail
fail=0
ok()  { echo "  ok    $*"; }
bad() { echo "  FAIL  $*"; fail=1; }
for pair in $TARGETS; do
  app="${pair%%=*}"; root="${pair#*=}"
  if grep -qF "\"commit\":\"$COMMIT\"" "$root/version.json" 2>/dev/null; then ok "$app: $root is at commit $COMMIT"
  else bad "$app: $root/version.json does not show commit $COMMIT"; fi
done
if nginx -t >/dev/null 2>&1; then ok "nginx configuration is valid"; else bad "nginx -t reports a configuration error"; fi
if systemctl is-active --quiet nginx; then ok "nginx service is running"; else bad "nginx service is not running"; fi
listening="$(ss -ltnH 2>/dev/null | awk '{print $4}')"
for port in 443 "$API_PORT"; do
  if printf '%s\n' "$listening" | grep -qE "[:.]$port\$"; then ok "port $port is listening"; else bad "nothing is listening on port $port"; fi
done
for d in "$HOME"/.nvm/versions/node/*/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done
if command -v pm2 >/dev/null; then
  if pm2 describe "$PM2_APP" 2>/dev/null | grep -E 'status' | grep -q online; then ok "pm2 process $PM2_APP is online"
  else bad "pm2 process $PM2_APP is not online"; fi
else
  echo "  skip  pm2 not found on the server; API process state not checked (port check above still applies)"
fi
exit "$fail"
REMOTE

step "Verifying on the server"
VERIFY_FAILED=0
targets=""
for app in $APPS; do targets="$targets $app=$(app_root "$app")"; done
remote "$VERIFY" "TARGETS=${targets# }" "COMMIT=$COMMIT" "API_PORT=$API_PORT" "PM2_APP=$PM2_APP" || VERIFY_FAILED=1

step "Verifying public URLs"
check_url() { # check_url <label> <url> [text the response must contain]
  local body
  if body="$(curl -fsS --max-time 20 --retry 2 --retry-delay 2 "$2" 2>&1)" && { [ -z "${3:-}" ] || printf '%s' "$body" | grep -qF -- "$3"; }; then
    say "  ok    $1"
  else
    say "  FAIL  $1 ($2)"; VERIFY_FAILED=1
  fi
}
for app in $APPS; do
  domain="$(app_domain "$app")"
  asset="$(grep -oE '/assets/[A-Za-z0-9._-]+\.js' "$(app_dir "$app")/dist/index.html" | head -1)"
  check_url "$app: https://$domain/ serves the new index.html" "https://$domain/?v=$TS" "$asset"
  check_url "$app: its script bundle is reachable" "https://$domain$asset"
  check_url "$app: public version.json shows commit ${COMMIT:0:7}" "https://$domain/version.json?v=$TS" "\"commit\":\"$COMMIT\""
  check_url "$app: a client-side route (/login) loads" "https://$domain/login" "$asset"
done
[ -z "$API_DOMAIN" ] || check_url "API health endpoint responds" "https://$API_DOMAIN/health"

say ""
say "Backup of the previous build(s): $SSH_TARGET:$BACKUP_BASE/$TS/ (backups are never deleted automatically)"
for app in $APPS; do
  say "Roll back $app:  ssh -i $SSH_KEY $SSH_TARGET 'rsync -a --delete $BACKUP_BASE/$TS/$app/ $(app_root "$app")/'"
done

if [ "$VERIFY_FAILED" -ne 0 ]; then
  printf '\nDEPLOYED, BUT VERIFICATION FAILED — the new files are live and at least one check above failed.\n' >&2
  exit 3
fi
printf '\nDEPLOY OK — commit %s is live.\n' "${COMMIT:0:7}"
