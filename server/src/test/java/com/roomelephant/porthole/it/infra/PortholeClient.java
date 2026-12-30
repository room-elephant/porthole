package com.roomelephant.porthole.it.infra;

import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * The HTTP client the tests call Porthole with. It names the JDK's client because Spring would otherwise pick one from
 * the classpath, and Apache's repeats a request that got a 503, which would hide it from the test.
 */
public final class PortholeClient {
    private PortholeClient() {}

    public static RestClient create() {
        return builder().build();
    }

    public static RestClient.Builder builder() {
        return RestClient.builder().requestFactory(new JdkClientHttpRequestFactory());
    }
}
