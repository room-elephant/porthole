#!/bin/bash
# Tests server/runner-native-hints.sh against temporary repositories and a fake gh.
set -uo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/runner-native-hints.sh"
HINTS=server/src/main/resources/META-INF/native-image/com.roomelephant/porthole-agent/reachability-metadata.json
RUN_URL=https://github.com/o/r/actions/runs/42
ROOT=$(mktemp -d)
trap 'rm -rf "$ROOT"' EXIT
FAILURES=0
CASES=0

fail() {
    local message=$1
    echo "FAILURE: $CASE: $message"
    FAILURES=$((FAILURES + 1))
}

# Creates a repository whose branch "feature" is pushed, and moves into it.
setup() {
    CASE=$1
    CASES=$((CASES + 1))
    WATCH_STATUS=0
    SWITCH_TO=
    COMMIT_WHILE_WAITING=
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
    "run watch")
        [[ -z "$SWITCH_TO" ]] || git checkout -q -b "$SWITCH_TO"
        [[ -z "$COMMIT_WHILE_WAITING" ]] || git commit -q --allow-empty -m "while waiting"
        exit "$WATCH_STATUS"
        ;;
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
    mkdir -p "$(dirname "$HINTS")" docker/templates .github/workflows lab
    echo old > "$HINTS"
    echo a > server/App.java
    echo a > docker/Dockerfile.jvm
    echo a > docker/entrypoint.sh
    echo a > docker/templates/application.yml
    echo a > docker/Makefile
    echo a > Makefile
    echo a > .dockerignore
    echo a > .github/workflows/reusable-native-hints.yml
    echo a > lab/x
    cp "$SCRIPT" server/ 2> /dev/null
    git add . && git commit -q -m first && git push -q -u origin feature
}

run() {
    OUTPUT=$(PATH="$FAKE_PATH" WATCH_STATUS="$WATCH_STATUS" SWITCH_TO="$SWITCH_TO" \
        COMMIT_WHILE_WAITING="$COMMIT_WHILE_WAITING" ./server/runner-native-hints.sh 2>&1)
    STATUS=$?
}

expect_status() {
    local expected=$1
    [[ "$STATUS" == "$expected" ]] || fail "expected exit $expected, got $STATUS: $OUTPUT"
}

expect_hints() {
    local expected=$1 actual
    actual=$(cat "$HINTS")
    [[ "$actual" == "$expected" ]] || fail "expected hints '$expected', got '$actual'"
}

expect_output() {
    local expected=$1
    [[ "$OUTPUT" == *"$expected"* ]] || fail "output lacks '$expected': $OUTPUT"
}

expect_gh() {
    local expected=$1
    grep -qF -- "$expected" "$GH_LOG" || fail "gh wasn't called with '$expected': $(cat "$GH_LOG")"
}

expect_no_gh() {
    [[ ! -s "$GH_LOG" ]] || fail "gh was called: $(cat "$GH_LOG")"
}

expect_refusal() {
    local message=$1 hints=$2
    expect_status 1
    expect_output "$message"
    expect_no_gh
    expect_hints "$hints"
}

setup "pushed branch"
run
expect_status 0
expect_hints new
expect_gh "workflow run ci-native-hints.yml --ref feature"
expect_gh "run watch 42 --exit-status"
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

setup "untracked file in server"
echo b > server/New.java
run
expect_refusal commit old

for file in server/App.java docker/Dockerfile.jvm docker/entrypoint.sh docker/templates/application.yml docker/Makefile \
    Makefile .dockerignore .github/workflows/reusable-native-hints.yml; do
    setup "modified $file"
    echo b > "$file"
    run
    expect_refusal commit old
done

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

setup "new hints staged but not committed"
echo new > "$HINTS"
git add "$HINTS"
run
expect_status 0
expect_output "Review and commit"

setup "hints file missing from the repository"
git rm -q "$HINTS"
git commit -q -m "delete the hints"
git push -q origin feature
run
expect_status 0
expect_hints new
expect_output "Review and commit"

setup "switched branch while waiting"
SWITCH_TO=elsewhere
run
expect_status 1
expect_hints old
expect_output "$RUN_URL"

setup "committed while waiting"
COMMIT_WHILE_WAITING=yes
run
expect_status 1
expect_hints old
expect_output "$RUN_URL"

setup "failed run"
WATCH_STATUS=1
run
expect_status 1
expect_hints old
expect_output "$RUN_URL"

if [[ "$FAILURES" -gt 0 ]]; then
    echo "$FAILURES checks failed"
    exit 1
fi
echo "All $CASES cases passed"
