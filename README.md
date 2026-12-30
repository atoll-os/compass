# Compass

Shows which way a phone or tablet points: a rose that turns with you, and the direction as a large number. GTK 4 and libadwaita, made for a 360 px wide phone, with large text, sideways and on a desktop.

- Magnetic or true north. The difference comes from the World Magnetic Model, which is in the app: no network.
- Tap the rose to mark a direction and find it again.
- Position and altitude, only when you ask: rounded to 100 m or coarser, never stored, never sent.
- A hint when the needle jumps and the sensor needs calibrating.
- The sensor runs only while the window can be seen, and the rose is drawn only when it turns.

## What it needs

- [iio-sensor-proxy](https://gitlab.freedesktop.org/hadess/iio-sensor-proxy) with a compass it supports (`HasCompass`). `monitor-sensor --compass` shows whether it has one.
- [GeoClue](https://gitlab.freedesktop.org/geoclue/geoclue) for true north and the position. The desktop asks you the first time.
- [Priel](https://github.com/atoll-os/priel) is optional: with it the main menu is a sheet.

## Which direction it shows

`CompassHeading` is where the **device's own top edge** points, in degrees clockwise from **magnetic** north, whatever the screen shows. (In iio-sensor-proxy's driver for Qualcomm sensor hubs it is the azimuth of the device's Y axis, as on Android; it means little while the device stands upright, so hold it flat.) Compass shows where the **top of the screen** points: it reads the screen's turn from Mutter's `DisplayConfig` and takes it off. Where nobody offers that interface, the screen counts as upright.

The sensor service says nothing about accuracy, so the hint to calibrate comes from the readings: four swings of 15° or more within four seconds.

## Files

One: `~/.config/eu.jumplink.Compass/settings.ini`, which north you chose. If that is true north, Compass asks for the position once each time it starts.

## Build

```sh
gjsify install
gjsify run build        # dist/compass.gjs.mjs
gjsify run start
gjsify test             # the arithmetic, on GJS and Node
gjsify run test:window  # the window on private desktops, with python-dbusmock in the place of the services
gjsify run package --target deb
```

Needs [gjsify](https://github.com/gjsify/gjsify), GJS, gettext, GTK 4.20 and libadwaita 1.8 or newer. The window's tests need mutter, at-spi2-core and python3-dbusmock.

## Later, perhaps

- A spirit level, from the same service's accelerometer.
- The next magnetic model: this one is made for 2025 to 2029, and the app says so when it is out of date.

## Licence

GPL-3.0-or-later. The magnetic model's coefficients (`src/core/wmm-2025.ts`) and its test values are from NOAA and the British Geological Survey, in the public domain.
