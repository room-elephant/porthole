package com.roomelephant.porthole.entries;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.roomelephant.porthole.entries.EndpointChoice.Custom;
import com.roomelephant.porthole.entries.EndpointChoice.Discovered;
import com.roomelephant.porthole.entries.EntryRef.ContainerRef;
import com.roomelephant.porthole.entries.EntryRef.LinkRef;
import com.roomelephant.porthole.entries.Icon.Library;
import com.roomelephant.porthole.entries.Icon.Upload;
import org.junit.jupiter.api.Test;

class EntryRecordTest {
    private static final LinkRef LINK = new LinkRef("3f2a9c1e5b7d4e8a9c217d4e5f6a8b90");
    private static final ContainerRef CONTAINER = new ContainerRef("walker", "app");
    private static final Custom URL = new Custom("http://192.168.50.1/");
    private static final String HASH = "a".repeat(64);
    private static final String TOO_LONG = "a".repeat(256);

    @Test
    void linkRequiresNameAndCustomEndpoint() {
        assertThatThrownBy(() -> new EntryRecord(LINK, null, null, URL, null, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("A link needs a name");
        assertThatThrownBy(() -> new EntryRecord(LINK, "Router", null, null, null, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("A link needs a URL");
        Discovered discovered = new Discovered("traefik:x");
        assertThatThrownBy(() -> new EntryRecord(LINK, "Router", null, discovered, null, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("A link's endpoint must be a URL");
        assertThatThrownBy(() ->
                        new EntryRecord(LINK, "Router", null, EndpointChoice.NONE, null, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("A link's endpoint must be a URL");
    }

    @Test
    void containerRejectsStack() {
        assertThatThrownBy(() -> new EntryRecord(CONTAINER, null, null, null, "base", false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Containers take their stack from Docker Compose");
    }

    @Test
    void trimsNameAndStackAndBlankStackIsNull() {
        EntryRecord link = new EntryRecord(LINK, "  Router ", null, URL, " base ", false, false, UpdateBadge.ALL);

        assertThat(link.name()).isEqualTo("Router");
        assertThat(link.stack()).isEqualTo("base");
        assertThat(new EntryRecord(LINK, "Router", null, URL, "   ", false, false, UpdateBadge.ALL).stack())
                .isNull();
    }

    @Test
    void rejectsNameOver255AndBlankName() {
        assertThatCode(() -> new EntryRecord(LINK, "a".repeat(255), null, URL, null, false, false, UpdateBadge.ALL))
                .doesNotThrowAnyException();
        assertThatThrownBy(() -> new EntryRecord(LINK, TOO_LONG, null, URL, null, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("name must be at most 255 characters");
        assertThatThrownBy(() -> new EntryRecord(CONTAINER, "  ", null, null, null, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("name must not be blank");
        assertThatThrownBy(() -> new EntryRecord(LINK, "Router", null, URL, TOO_LONG, false, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("stack must be at most 255 characters");
    }

    @Test
    void emptyContainerRecordIsEmpty() {
        assertThat(EntryRecord.container(CONTAINER).isEmpty()).isTrue();
        assertThat(new EntryRecord(CONTAINER, "x", null, null, null, false, false, UpdateBadge.ALL).isEmpty())
                .isFalse();
        assertThat(new EntryRecord(CONTAINER, null, new Library("coredns"), null, null, false, false, UpdateBadge.ALL)
                        .isEmpty())
                .isFalse();
        assertThat(new EntryRecord(CONTAINER, null, null, EndpointChoice.NONE, null, false, false, UpdateBadge.ALL)
                        .isEmpty())
                .isFalse();
        assertThat(new EntryRecord(LINK, "Router", null, URL, null, false, false, UpdateBadge.ALL).isEmpty())
                .isFalse();
    }

    @Test
    void iconPatterns() {
        assertThatCode(() -> new Library("coredns")).doesNotThrowAnyException();
        assertThatThrownBy(() -> new Library("Bad Name")).isInstanceOf(IllegalArgumentException.class);
        assertThatCode(() -> new Upload(HASH + ".png")).doesNotThrowAnyException();
        assertThatCode(() -> new Upload(HASH + ".svg")).doesNotThrowAnyException();
        String shortHash = "a".repeat(32) + ".png";
        assertThatThrownBy(() -> new Upload(shortHash)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Upload(HASH + ".gif")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void customEndpointRequiresHttpUrl() {
        assertThatThrownBy(() -> new Custom("ftp://x")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Custom("http://user:pw@x/")).isInstanceOf(IllegalArgumentException.class);
        assertThatCode(() -> new Custom("https://x.example/")).doesNotThrowAnyException();
    }

    @Test
    void discoveredEndpointRequiresIdUpTo255() {
        assertThatThrownBy(() -> new Discovered(" ")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Discovered(TOO_LONG)).isInstanceOf(IllegalArgumentException.class);
        assertThatCode(() -> new Discovered("traefik:https://app/")).doesNotThrowAnyException();
    }

    @Test
    void hiddenAloneIsNotEmpty() {
        assertThat(new EntryRecord(CONTAINER, null, null, null, null, true, false, UpdateBadge.ALL).isEmpty())
                .isFalse();
    }

    @Test
    void favoriteAloneIsNotEmpty() {
        assertThat(new EntryRecord(CONTAINER, null, null, null, null, false, true, UpdateBadge.ALL).isEmpty())
                .isFalse();
    }

    @Test
    void linkCanBeFavorite() {
        assertThat(new EntryRecord(LINK, "Router", null, URL, null, false, true, UpdateBadge.ALL).favorite())
                .isTrue();
    }

    @Test
    void linkCannotBeHidden() {
        assertThatThrownBy(() -> new EntryRecord(LINK, "Router", null, URL, null, true, false, UpdateBadge.ALL))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Links can't be hidden");
    }

    @Test
    void badgeOffAloneIsNotEmpty() {
        assertThat(new EntryRecord(CONTAINER, null, null, null, null, false, false, UpdateBadge.NONE).isEmpty())
                .isFalse();
    }

    @Test
    void linkHasNoUpdateBadge() {
        assertThatThrownBy(() -> new EntryRecord(LINK, "Router", null, URL, null, false, false, UpdateBadge.NONE))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Links have no update badge");
    }
}
