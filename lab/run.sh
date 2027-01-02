#!/usr/bin/env bash
# Starts the fake Docker hosts and containers, then the app. Ctrl-C stops everything.
set -euo pipefail
set -m # Each background job gets its own process group, so it can be stopped as a whole.

LAB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$LAB")"
DATA="$LAB/.data" # A copy of lab/seed, so that the app never changes files in git.
URL="http://localhost:5173"
LOGIN_URL="http://localhost:5180" # The same front end behind a fake login.
READY_TIMEOUT_SECONDS=300
STOP_TIMEOUT_SECONDS=25

server_pid=""
client_pid=""
login_pid=""

log() { printf '[lab] %s\n' "$*"; }
fail() {
  printf '[lab] ERROR: %s\n' "$*" >&2
  exit 1
}

daemons() { docker compose -f "$LAB/compose.yml" "$@"; }

# shellcheck source=lab/scenarios/standalone.sh
source "$LAB/scenarios/standalone.sh"

# Usage: on <lab-a|lab-b> <docker args...>
on() {
  local host="$1" port=23751
  [[ "$host" == lab-b ]] && port=23752
  shift
  docker -H "tcp://127.0.0.1:$port" "$@"
}

# Usage: create_stacks <lab-a|lab-b>
create_stacks() {
  local host="$1" stack
  for stack in "$LAB/scenarios/$host"/*.yml; do
    on "$host" compose -f "$stack" up -d --pull always --quiet-pull
  done
}

# Everything on the fake hosts belongs to the lab. Leaves the pulled images.
remove_containers() {
  local host ids
  for host in lab-a lab-b; do
    ids="$(on "$host" ps --all --quiet)"
    # shellcheck disable=SC2086 # One argument per container.
    [[ -z "$ids" ]] || on "$host" rm --force --volumes $ids >/dev/null
  done
}

port_in_use() {
  local port="$1"
  lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
}

require_free() {
  local port
  for port in "$@"; do
    port_in_use "$port" && fail "port $port is already in use. Stop whatever is using it and run make lab again."
  done
  return 0
}

# Usage: start_job <log prefix> <command...>. Sets job_pid.
start_job() {
  local prefix="$1"
  shift
  # Input comes from /dev/null because a background job that reads the terminal gets suspended.
  ("$@" </dev/null 2>&1 | awk -v prefix="[$prefix] " '{ print prefix $0; fflush() }') &
  job_pid=$!
  disown "$job_pid" # Stops bash printing "Terminated" when the job is stopped.
}

is_running() {
  local pid="$1"
  [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null
}

stop_job() {
  local pid="$1" waited=0
  is_running "$pid" || return 0
  kill -TERM -- "-$pid" 2>/dev/null || true
  while is_running "$pid" && ((waited < STOP_TIMEOUT_SECONDS)); do
    sleep 1
    waited=$((waited + 1))
  done
  kill -KILL -- "-$pid" 2>/dev/null || true
}

cleanup() {
  local status=$?
  trap - EXIT INT TERM
  log "Stopping the app and removing the fake containers..."
  stop_job "$server_pid"
  stop_job "$client_pid"
  stop_job "$login_pid"
  # A host that lab/container.sh took offline would never answer. One call each: an error for one stops the other.
  daemons unpause lab-a >/dev/null 2>&1 || true
  daemons unpause lab-b >/dev/null 2>&1 || true
  remove_containers 2>/dev/null || true
  daemons down --timeout 5 >/dev/null 2>&1 || true
  log "Stopped."
  # Ctrl-C is the normal way to stop, so make shouldn't report an error.
  ((status == 130)) && exit 0
  exit "$status"
}

wait_for_url() {
  local url="$1" pid="$2" name="$3" waited=0
  until curl -fsS -o /dev/null --max-time 15 "$url" 2>/dev/null; do
    is_running "$pid" || fail "the $name stopped during startup. See the log above."
    ((waited < READY_TIMEOUT_SECONDS)) || fail "the $name wasn't ready after ${READY_TIMEOUT_SECONDS}s."
    sleep 1
    waited=$((waited + 1))
  done
}

wait_for_docker_api() {
  local host="$1" waited=0
  until docker -H "$host" info >/dev/null 2>&1; do
    ((waited < READY_TIMEOUT_SECONDS)) || fail "the Docker API at $host wasn't ready after ${READY_TIMEOUT_SECONDS}s."
    sleep 1
    waited=$((waited + 1))
  done
}

docker info >/dev/null 2>&1 || fail "Docker isn't running. Start it and run make lab again."

# Checked before the cleanup below, so a second make lab can't take down one that's already running.
require_free 9753 5173 5180 5181

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

log "Starting the fake Docker hosts and Docker Hub (the first run downloads them)..."
daemons down --timeout 5 >/dev/null 2>&1 || true
require_free 23750 23751 23752 23759 18100-18119
daemons up -d --wait
wait_for_docker_api "tcp://127.0.0.1:23751"
wait_for_docker_api "tcp://127.0.0.1:23752"

log "Creating the fake containers ..."
remove_containers # Leftovers from a run that didn't get to clean up.
create_stacks lab-a
create_stacks lab-b
create_standalone
on lab-b pause plex >/dev/null

if [[ ! "$ROOT/client/node_modules/.package-lock.json" -nt "$ROOT/client/package-lock.json" ]]; then
  log "Installing client dependencies..."
  make -C "$ROOT/client" install
fi

log "Starting the back and front ends..."
export SPRING_CONFIG_ADDITIONALLOCATION="file:$LAB/application.yml"
export PORTHOLE_DATA_DIR="$DATA"
PORTHOLE_SELFCONTAINERID="$(on lab-a inspect --format '{{.Id}}' porthole)"
export PORTHOLE_SELFCONTAINERID
rm -rf "$DATA"
cp -R "$LAB/seed" "$DATA"
start_job server make -C "$ROOT/server" dev
server_pid=$job_pid
start_job client npm --prefix "$ROOT/client" run dev -- --strictPort --config "$LAB/client.vite.config.mjs"
client_pid=$job_pid
start_job login npm --prefix "$ROOT/client" run dev -- --config "$LAB/login.vite.config.mjs"
login_pid=$job_pid

wait_for_url "http://localhost:9753/api/dashboard" "$server_pid" "back end"
wait_for_url "$URL" "$client_pid" "front end"
wait_for_url "$LOGIN_URL" "$login_pid" "fake login"

printf '\n[lab] Ready: %s\n[lab] Press Ctrl-C to stop. What you change in the app is forgotten at the next start.\n[lab] Change containers from another terminal with lab/container.sh (try: lab/container.sh list).\n[lab] Behind a fake login: %s. Expire it with lab/session.sh expire.\n\n' "$URL" "$LOGIN_URL"

while is_running "$server_pid" && is_running "$client_pid" && is_running "$login_pid"; do
  sleep 1
done
fail "the back end, front end or fake login stopped unexpectedly. See the log above."
