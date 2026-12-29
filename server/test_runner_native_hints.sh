#!/bin/bash
# Tests server/runner-native-hints.sh against temporary repositories and a fake gh.
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/runner-native-hints.sh"
HINTS=server/src/main/resources/META-INF/native-image/com.roomelephant/porthole-agent/reachability-metadata.json
RUN_URL=https://github.com/o/r/actions/runs/42
ROOT=$(mktemp -d)
trap 'rm -rf "$ROOT"' EXIT
FAILURES=0

fail() {
    echo "FAILURE: $CASE: $1"
    FAILURES=$((FAILURES + 1))
}

# Creates a repository whose branch "feature" is pushed, and moves into it.
setup() {
    CASE=$1
    WATCH_STATUS=0
    local dir
    dir=$(mktemp -d "$ROOT/case-XXXXXX")
    export GH_LOG="$dir/gh.log"
    touch "$GH_LOG"
    mkdir "$dir/bin"
    cat > "$dir/bin/gh" <<'GH'
#!/bin/bash
echo "$*" >> "$GH_LOG"
case "$1 $2" in
    "workflow run") echo "https://github.com/o/r/actions/runs/42" ;;
    "run watch") exit "$WATCH_STATUS" ;;
    "run download")
        while [ $# -gt 0 ]; do
            if [ "$1" = --dir ]; then echo new > "$2/reachability-metadata.json"; fi
            shift
        done
        ;;
esac
GH
    chmod +x "$dir/bin/gh"
    FAKE_PATH="$dir/bin:$PATH"

    git init -q --bare "$dir/origin.git"
    git init -q "$dir/repo"
    cd "$dir/repo" || exit 1
    git config user.name test
    git config user.email test@example.com
    git config commit.gpgsign false
    git remote add origin "$dir/origin.git"
    git checkout -q -b feature
    mkdir -p "$(dirname "$HINTS")" docker lab
    echo old > "$HINTS"
    echo a > server/App.java
    echo a > docker/Dockerfile.jvm
    echo a > lab/x
    cp "$SCRIPT" server/ 2> /dev/null
    git add . && git commit -q -m first && git push -q -u origin feature
}

run() {
    OUTPUT=$(PATH="$FAKE_PATH" WATCH_STATUS="$WATCH_STATUS" ./server/runner-native-hints.sh 2>&1)
    STATUS=$?
}

expect_status() { [ "$STATUS" = "$1" ] || fail "expected exit $1, got $STATUS: $OUTPUT"; }
expect_hints() { [ "$(cat "$HINTS")" = "$1" ] || fail "expected hints '$1', got '$(cat "$HINTS")'"; }
expect_output() { echo "$OUTPUT" | grep -qF -- "$1" || fail "output lacks '$1': $OUTPUT"; }
expect_gh() { grep -qF -- "$1" "$GH_LOG" || fail "gh wasn't called with '$1': $(cat "$GH_LOG")"; }
expect_no_gh() { [ ! -s "$GH_LOG" ] || fail "gh was called: $(cat "$GH_LOG")"; }

expect_refusal() {
    expect_status 1
    expect_output "$1"
    expect_no_gh
    expect_hints "$2"
}

setup "pushed branch"
run
expect_status 0
expect_hints new
expect_gh "workflow run ci-native-hints.yml --ref feature"
expect_gh "run watch 42"
expect_gh "run download 42 -n native-hints"

setup "unpushed commit"
git commit -q --allow-empty -m second
run
expect_refusal push old

setup "branch never pushed"
git checkout -q -b other
run
expect_refusal push old

setup "detached HEAD"
git checkout -q --detach
run
expect_refusal branch old

setup "modified file in server"
echo b > server/App.java
run
expect_refusal commit old

setup "untracked file in server"
echo b > server/New.java
run
expect_refusal commit old

setup "modified Dockerfile.jvm"
echo b > docker/Dockerfile.jvm
run
expect_refusal commit old

setup "modified file elsewhere"
echo b > lab/x
run
expect_status 0
expect_hints new

setup "only the hints modified"
echo earlier > "$HINTS"
run
expect_status 0
expect_hints new

setup "failed run"
WATCH_STATUS=1
run
expect_status 1
expect_hints old
expect_output "$RUN_URL"

if [ "$FAILURES" -gt 0 ]; then
    echo "$FAILURES checks failed"
    exit 1
fi
echo "All 10 cases passed"
