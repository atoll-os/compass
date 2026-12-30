#!/bin/sh
# The window against stand-ins for iio-sensor-proxy and GeoClue, each test on a private desktop, four at a time.
# Needs mutter, at-spi2-core, python3-gi, python3-dbus and python3-dbusmock. Names of tests as arguments run only those.
set -eu
cd "$(dirname "$0")"
export PY="${PYTHON:-python3}"
[ $# -gt 0 ] || set -- $("$PY" -B window_test.py --list)
printf '%s\n' "$@" | xargs -P "${JOBS:-4}" -I{} \
	timeout 90 dbus-run-session --config-file=session.conf -- "$PY" -B window_test.py {}
