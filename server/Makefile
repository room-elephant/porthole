.PHONY: format-check format build test test-one coverage arch package it native-hints test-runner-native-hints native dev openapi

MVN ?= mvn

format-check:
	$(MVN) spotless:check

format:
	$(MVN) spotless:apply

dev:
	$(MVN) spring-boot:run -Dspotless.check.skip=true

build:
	$(MVN) compile -Dspotless.check.skip=true

package:
	$(MVN) package -DskipTests -Dspotless.check.skip=true

test:
	$(MVN) test -Dspotless.check.skip=true

test-one:
	$(MVN) test -Dtest=$(TEST) -Dspotless.check.skip=true

# Checks the coverage gates in pom.xml against the last test run, so run it right after `make test`. JaCoCo passes when
# there is no recording.
coverage:
	@test -f target/jacoco.exec || { echo "No coverage recorded. Run 'make test' first." >&2; exit 1; }
	$(MVN) jacoco:check@check

# The slice rules and the diagrams in docs/architecture, which `make test` leaves out.
arch:
	$(MVN) test -Dtest='ArchitectureTest,C3ArchTest,PackagesArchTest' -Dspotless.check.skip=true

it:
	$(MVN) verify -Pintegration-tests -Dspotless.check.skip=true

native-hints:
	$(MVN) verify -Pgenerate-native-hints -Dspotless.check.skip=true

# Tests runner-native-hints.sh, behind the root `make runner-server-native-hints`, with a fake gh.
test-runner-native-hints:
	./test_runner_native_hints.sh

openapi:
	$(MVN) verify -Popenapi

native:
	$(MVN) -Pnative package native:compile -DskipTests -Dspotless.check.skip=true
