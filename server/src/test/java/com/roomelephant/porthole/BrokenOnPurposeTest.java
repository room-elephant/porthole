package com.roomelephant.porthole;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class BrokenOnPurposeTest {

    @Test
    void failsOnPurposeToSeeWhatCiShows() {
        assertEquals("passes", "fails");
    }
}
