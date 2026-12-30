# Architecture diagrams

[← Back to Architecture](../ARCHITECTURE.md)

The sources of the diagrams in [ARCHITECTURE.md](../ARCHITECTURE.md). You edit the sources by hand; the pictures in [`generated/`](generated/) are drawn from them and committed, so that a PR shows how they changed.

## Update the Diagrams

1. Edit the source for what you changed:

   | You changed | Edit |
   |---|---|
   | A slice, or a dependency between slices | `c4model.c3.dsl` and `packages.puml` |
   | A package inside a slice, or a dependency between its packages | `packages.puml` and `<slice>-packages.puml`, or `versions-registry-packages.puml` inside `versions.registry` |
   | People, external systems, containers, views or styles | `c4model.c1+c2.dsl` |

2. Run `make -C server arch`. It checks the sources against the code and draws the pictures again. It fails when it redrew something.
3. Commit what it wrote and run it again. The second run passes.

[`codecity.sh`](codecity.sh) draws the Code City. Run it before a PR that changes Java, and commit the picture; no test checks it. It needs macOS, Chrome and Python 3.10+.

## Sources

- [`c4model.c1+c2.dsl`](c4model.c1+c2.dsl): the people, external systems and containers, every view and the styles. It includes the next file. To explore it interactively, open it in [structurizr.com/dsl](https://structurizr.com/dsl).
- [`c4model.c3.dsl`](c4model.c3.dsl): the server's components, one per slice, and the dependencies between them. Each component's `pkg:` tags name the packages it holds.
- [`packages.puml`](packages.puml): every production package and the dependencies between them, grouped by slice.
- [`fleet-packages.puml`](fleet-packages.puml), [`versions-packages.puml`](versions-packages.puml), [`entries-packages.puml`](entries-packages.puml) and [`dashboard-packages.puml`](dashboard-packages.puml): a slice's root package, its direct subpackages, and the dependencies between them.
- [`versions-registry-packages.puml`](versions-registry-packages.puml): the same, one level down, for `versions.registry`.

Dependencies on `shared` aren't drawn, since every slice may use it.

In the package diagrams, each box's hidden stereotype is the package it stands for: `<<..porthole.fleet.docker..>>` includes subpackages, and `<<..porthole.fleet>>` is that package alone. `packages.puml` uses only the second form, so that no class is in two boxes.

A cycle is drawn as one red line with a head at each end, `[a] <-[#C62828]-> [b]`. ArchUnit can't read that line, so add the two dependencies as hidden arrows too: `[a] -[hidden]-> [b]` and `[b] -[hidden]-> [a]`.

## What the Tests Check

- **`C3ArchTest`:** the components and arrows in `c4model.c3.dsl` match the code.
- **`PackagesArchTest`:** the boxes and arrows in the package diagrams match the code.
- **`ArchitectureTest`:** which dependencies are allowed at all. The diagrams show the ones that exist.

They run with `make -C server arch` and in server CI; `make -C server test` leaves them out. Most failures say what to fix. Two don't:

- **A class "should adhere to PlantUML diagram":** the code has a dependency that the diagram doesn't draw. Add the arrow, or remove the dependency.
- **A package that isn't in your branch:** it was left in `server/target/classes` by another one. Run `mvn -f server/pom.xml clean`.

## Generated Files

`generated/c4views/` holds the C4 views, `generated/*-packages.svg` and `generated/packages.svg` the package diagrams, and `generated/codecity.jpg` the Code City. Don't edit them.

A picture is drawn again only when its source changes, so updating PlantUML doesn't change the existing ones. To draw them all again, delete the `.svg` files in `generated/` and `generated/c4views/`, and run `make -C server arch`.
