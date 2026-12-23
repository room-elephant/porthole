package com.roomelephant.porthole.it.infra;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.junit.jupiter.api.Tag;

/**
 * Leaves a test out when native hints are recorded, where every app start is slow: the test needs its own app, but
 * recordings showed that other tests reach the same hints. It still runs against the JVM and native images.
 */
@Tag("no-new-hints")
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface NoNewHints {}
