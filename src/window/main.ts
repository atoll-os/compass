// First: the strings of the modules below are looked up when they run.
import './i18n-init.ts';

import GLib from 'gi://GLib?version=2.0';
import Gtk from 'gi://Gtk?version=4.0';

import { runAdwaitaApp } from '@gjsify/adwaita-app';

import { _ } from '../core/i18n.ts';
import { APP_ID, VERSION } from '../core/identity.ts';
import { CSS } from './style.ts';
import { createWindow } from './window.ts';

Gtk.Window.set_default_icon_name(APP_ID);

/** `data/icons` beside `dist` when this runs from the source tree; an installed app has a theme. */
function sourceIcons(): string | undefined {
  const [bundle] = GLib.filename_from_uri(import.meta.url);
  const dir = GLib.build_filenamev([GLib.path_get_dirname(bundle), '..', 'data', 'icons']);
  return GLib.file_test(dir, GLib.FileTest.IS_DIR) ? dir : undefined;
}

const code = await runAdwaitaApp({
  applicationId: APP_ID,
  iconDir: sourceIcons(),
  css: CSS,
  // Ctrl+Q closes the window instead, which lets go of the sensor
  quitAction: false,
  about: {
    applicationName: _('Compass'),
    applicationIcon: APP_ID,
    version: VERSION,
    developerName: 'The Atoll authors',
    copyright: '© 2026 The Atoll authors',
    comments: _('See where you are facing'),
    license: 'GPL-3.0-or-later',
  },
  createWindow: (app) => {
    const window = createWindow(app);
    // for screenshots: `WIDTHxHEIGHT`
    const size = /^(\d+)x(\d+)$/.exec(GLib.getenv('COMPASS_WINDOW_SIZE') ?? '');
    if (size) window.set_default_size(Number(size[1]), Number(size[2]));
    return window;
  },
});
process.exit(code);
