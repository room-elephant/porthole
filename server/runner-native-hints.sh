#!/bin/bash
# Regenerates the native hints on a GitHub runner, from the current branch as it is on GitHub, and puts the result in
# the source tree. Recordings made on other machines can differ, so CI compares with the runner's.
set -euo pipefail

WORKFLOW=ci-native-hints.yml
HINTS=server/src/main/resources/META-INF/native-image/com.roomelephant/porthole-agent/reachability-metadata.json

die() {
    echo "$1" >&2
    exit 1
}

cd "$(dirname "$0")/.."

BRANCH=$(git symbolic-ref --quiet --short HEAD) || die "Check out a branch first: the runner records a branch."

# Everything that shapes the recording. Keep in step with the paths in ci-native-hints.yml.
CHANGES=$(git status --porcelain --untracked-files=all -- \
    server docker/Dockerfile.jvm docker/entrypoint.sh docker/templates docker/Makefile Makefile .dockerignore \
    .github/workflows/ci-native-hints.yml .github/workflows/reusable-native-hints.yml ":(exclude)$HINTS")
[[ -z "$CHANGES" ]] || die "The runner only sees what's on GitHub. First commit and push these changes:
$CHANGES"

git fetch --quiet origin "refs/heads/$BRANCH" 2> /dev/null ||
    die "Could not fetch $BRANCH from origin. If it isn't there yet, push it first."
COMMIT=$(git rev-parse HEAD)
[[ "$COMMIT" == "$(git rev-parse FETCH_HEAD)" ]] ||
    die "$BRANCH is not the same here and on origin: push or pull first."

RUN_URL=$(gh workflow run "$WORKFLOW" --ref "$BRANCH" | grep -Eo 'https://[^ ]+/actions/runs/[0-9]+' | head -1) ||
    die "Could not start $WORKFLOW, or gh didn't print the run's link. Check the message above, or update gh."
RUN_ID=${RUN_URL##*/}
echo "Recording on $BRANCH, about 6 minutes: $RUN_URL"

gh run watch "$RUN_ID" --exit-status --interval 15 > /dev/null ||
    die "The recording failed, or gh lost the connection to it. The hints here are unchanged. See $RUN_URL"

[[ "$(git symbolic-ref --quiet --short HEAD)" == "$BRANCH" && "$(git rev-parse HEAD)" == "$COMMIT" ]] ||
    die "You left $BRANCH or changed its last commit while it was recording, so the hints here are unchanged.
The recording of ${COMMIT:0:7} is in $RUN_URL"

DOWNLOAD=$(mktemp -d)
trap 'rm -rf "$DOWNLOAD"' EXIT
gh run download "$RUN_ID" -n native-hints --dir "$DOWNLOAD"
mkdir -p "$(dirname "$HINTS")"
cp "$DOWNLOAD/reachability-metadata.json" "$HINTS"

# git diff leaves untracked files out, so check that the file is tracked too.
if git ls-files --error-unmatch -- "$HINTS" > /dev/null 2>&1 && git diff --quiet HEAD -- "$HINTS"; then
    echo "The committed native hints are already up to date."
else
    echo "The native hints changed. Review and commit $HINTS"
fi
