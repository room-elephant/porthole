package com.roomelephant.porthole.endpoints;

import com.roomelephant.porthole.shared.UrlScheme;
import org.jspecify.annotations.NullMarked;

/** Where a published port is reached. Docker doesn't say which protocol it speaks, so the scheme is only a guess. */
@NullMarked
public record PortAddress(String host, int port, UrlScheme suggestedScheme) {
    public String url(UrlScheme scheme) {
        return EndpointUrls.publishedPortUrl(scheme, host, port);
    }
}
