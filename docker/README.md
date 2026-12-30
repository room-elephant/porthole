# docker

The images, their entrypoint and their default configuration. Every build uses the repository root as its context.

| File | Purpose |
|------|---------|
| `Dockerfile` | Production image, built by the release. Wraps a Linux native executable that must already be at `porthole` in the repository root. |
| `Dockerfile.jvm` | Runs the JAR from `server/target`. For integration tests, recording native hints and local use. It has no `HEALTHCHECK`. |
| `entrypoint.sh` | Gives the application access to the Docker socket and drops root |
| `templates/` | The `application.yml` and `icons.yml` that the images put in `/app/config/` |
| `test_entrypoint.sh` | Tests the entrypoint of an image |

## Build

```bash
make jvm-image   # porthole-jvm:latest, from the JAR in server/target
```

Package the server first, with `make -C ../server package`, or `make -C .. bundle` to include the dashboard. To build the production image, see [Docker Image](../docs/DEVELOPMENT.md#docker-image).

### How the JVM image starts fast

The integration tests start it about 40 times, so a training run during the image build records an [AOT cache](https://openjdk.org/jeps/514), and the application runs with the C1 compiler only. Both are set in `JDK_JAVA_OPTIONS`.

Recording native hints clears that variable, because the agent doesn't see classes that come from the cache. It also runs the single JAR instead of the unpacked application, which starts twice as fast with the agent attached.

## Test the Entrypoint

```bash
make test
```

This builds the production image as `porthole:ci-test`, around an empty file instead of the executable, and checks that the entrypoint runs as UID 65532 without a socket and joins the group of a mounted one. The case where the socket belongs to group 0 isn't tested. It may ask for `sudo`, to change the owner of a test socket.

It leaves an empty `porthole` file in the repository root. Delete it, and don't commit it.

## Debug the JVM Container

Start the JVM image with the debugger on port 5005, then attach with the **Porthole container** IntelliJ configuration:

```bash
make -C .. bundle
make jvm-image
docker run --rm -p 9753:9753 -p 127.0.0.1:5005:5005 \
  -e JDK_JAVA_OPTIONS= \
  -e JAVA_TOOL_OPTIONS="-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:5005" \
  -v /var/run/docker.sock:/var/run/docker.sock \
  porthole-jvm:latest
```

Keep the debugger on `127.0.0.1`: it has no login, and this container can control Docker. Clearing `JDK_JAVA_OPTIONS` turns off the image's fast-startup settings; its AOT cache doesn't work with a debugger.

## More

- [Runtime design and permissions](../docs/ARCHITECTURE.md#docker-runtime-design)
- [Configuration and the data volume](../docs/USING_PORTHOLE.md)
