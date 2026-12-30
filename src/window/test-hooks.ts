/** Only with COMPASS_TRACE set, for tests/window: what no test can reach from outside. */
import type Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio?version=2.0';
import GLib from 'gi://GLib?version=2.0';

import type { Dial } from './dial.ts';

export function testHooks(window: Adw.ApplicationWindow, dial: Dial): void {
  if (!GLib.getenv('COMPASS_TRACE')) return;
  const hide = new Gio.SimpleAction({ name: 'test-minimize' });
  hide.connect('activate', () => window.minimize());
  const show = new Gio.SimpleAction({ name: 'test-present' });
  // no app may bring itself back from being minimized on Wayland, so this is another surface
  show.connect('activate', () => {
    window.visible = false;
    window.present();
  });
  window.add_action(hide);
  window.add_action(show);
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
    printerr(`trace drawn=${dial.drawn} shown=${dial.shown.toFixed(1)}`);
    return GLib.SOURCE_CONTINUE;
  });
}
