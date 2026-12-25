package com.roomelephant.porthole.versions;

import static org.junit.jupiter.api.Assertions.*;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.*;
import org.junit.jupiter.api.Test;

class ReleasePolicyTest {
    @Test
    void selectsNumericMaximumAndDeterministicAliases() {
        assertEquals("2147483648.0", latest("7", "1.2-alpine", "2.0-rc1", "v1.2.3", "2147483648.0"));
        assertEquals("v1.0.0", latest("v1.0.0", "1.0"));
        assertEquals("v1.0.0", latest("1.0", "v1.0.0"));
        assertNull(latest("latest", "7", "1.2-alpine"));
    }

    /** Nothing says how the installed release is numbered, so every numeric tag counts. */
    private static String latest(String... tags) {
        var image = ImageReference.tryParse("nginx:latest").orElseThrow();
        return new ReleasePolicy().latest(image, "latest", new TagCatalogue(List.of(tags)));
    }
}
