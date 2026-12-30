.PHONY: jvm-image build test

# Docker builds require the repo root as context (files are copied from server/target, docker/, etc.)
ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST)))..)

jvm-image:
	docker build -t porthole-jvm:latest -f $(ROOT)/docker/Dockerfile.jvm $(ROOT)

# The Dockerfile copies the native executable from the root. Without one there, an empty file stands in for it during
# the build. A real executable is used and kept.
build:
	@if [ ! -s "$(ROOT)/porthole" ]; then \
		trap 'rm -f "$(ROOT)/porthole"' EXIT; \
		trap 'exit 1' HUP INT TERM; \
		touch "$(ROOT)/porthole"; \
	fi; \
	docker build -t porthole:ci-test -f "$(ROOT)/docker/Dockerfile" "$(ROOT)"

test: build
	$(ROOT)/docker/test_entrypoint.sh porthole:ci-test
