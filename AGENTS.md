# AGENTS.md

Compass: GTK 4 on GJS through gjsify. What it does and what the sensor's heading means: [README.md](README.md).

|layout: `src/core` (arithmetic and words, no gi, tested on GJS and Node) · `src/services` (D-Bus: sensor, GeoClue, the screen's turn; the one setting) · `src/window`
|power: the sensor is claimed and GeoClue asked only while the window is seen; the dial draws only a change. `tests/window` counts frames and claims
|privacy: the position stays in memory. Never write, log or send it
|the claim's answer comes only with the first reading (iio-sensor-proxy), so it has no timeout; a claim and its release are 1 s apart, some versions crash on faster ones
|a heading counts only after the claim is answered: before that the service gives an old one. `tests/window/late_sensor.py` does the same, dbusmock cannot
|announcements go through the window: a widget no screen reader has looked at has no voice
|strings: gettext, English msgids, `po/de.po` complete; `dev/i18n.sh extract` after a change
|gates: `gjsify run check`, `lint`, `build`, `gjsify format --check .`, `gjsify test`, `gjsify run test:window` (build first)
|`tests/window` has a runtime directory of its own: the accessibility bus listens at a fixed place in it and would take the person's away
|a new magnetic model: replace `src/core/wmm-2025.ts` and `tests/unit/wmm-values.ts` from NOAA's archive
