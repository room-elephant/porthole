# The containers without a stack, which Compose can't create. run.sh reads this file.
create_standalone() {
  # Porthole's own container, as far as the app knows: run.sh tells it this ID. Up to date, from GHCR.
  on lab-a run --detach --quiet --pull always --name porthole --publish 18102:80 \
    ghcr.io/room-elephant/porthole:latest >/dev/null

  # Several ports and none chosen, so its tile opens the settings. Renamed. A pre-release that leads to a release.
  on lab-b run --detach --quiet --pull always --name portainer --publish 18115:80 --publish 18116:80 \
    portainer/portainer-ce:2.33.0-rc2 >/dev/null

  # Has an update, and a newer version that has no -bookworm tag.
  on lab-b run --detach --quiet --pull always --name nginx --publish 18118:80 nginx:1.28.0-bookworm >/dev/null

  # Hidden, and created without ever being started. Versions that start with a year have no major version.
  on lab-b create --quiet --pull always --name home-assistant --publish 18117:80 \
    homeassistant/home-assistant:2026.10.1 >/dev/null
}
