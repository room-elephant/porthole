#!/usr/bin/env bash
# Changes the fake login while `make lab` runs, to watch Porthole on http://localhost:5180 react.
#
#   lab/session.sh expire    Porthole's session ends: the page reloads once and is logged in again
#   lab/session.sh logout    the main login ends too: the page reloads to the login page
#   lab/session.sh break     API requests always redirect: the page reloads once, then shows an error
#   lab/session.sh restore   everything works again; refresh the page after break
#
# The page reacts within a few seconds, or when its tab is next shown.
set -euo pipefail

case "${1:-}" in
  expire | logout | break | restore) ;;
  *)
    sed -n '2,9p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
    exit 2
    ;;
esac

curl -fsS -X POST "http://localhost:5181/session/$1" || {
  printf "The lab login isn't reachable. Start the lab with make lab first.\n" >&2
  exit 1
}
printf 'Done: %s.\n' "$1"
