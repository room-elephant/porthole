package com.roomelephant.porthole.dashboard;

import com.roomelephant.porthole.shared.ImageReference;
import java.util.Locale;
import java.util.Map;
import org.jspecify.annotations.NullMarked;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * Picks a Dashboard Icons library name for an image: the mapping for its owner and name, else the mapping for its name,
 * else the name itself.
 */
@NullMarked
@Component
public class DefaultIcons {
    static final String DOCKER = "docker";

    private final Map<String, String> iconMappings;

    public DefaultIcons(Map<String, String> iconMappings) {
        this.iconMappings = Map.copyOf(iconMappings);
    }

    public String nameFor(@Nullable String image) {
        return ImageReference.tryParse(image).map(this::nameFor).orElse(DOCKER);
    }

    private String nameFor(ImageReference image) {
        String mapped = iconMappings.get(image.ownerAndName());
        if (mapped == null) mapped = iconMappings.get(image.leafName());
        return mapped != null
                ? mapped
                : image.leafName().toLowerCase(Locale.ROOT).replace('_', '-');
    }
}
