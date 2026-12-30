/**
 * How far the screen is turned, from Mutter's DisplayConfig (GNOME, and Phosh offers the same). Wayland tells an
 * app nothing about it. Where nobody answers, the screen counts as upright.
 */
import Gio from 'gi://Gio?version=2.0';

import { screenTurn, type Screen } from '../core/screen.ts';
import { call } from './bus.ts';

const NAME = 'org.gnome.Mutter.DisplayConfig';
const PATH = '/org/gnome/Mutter/DisplayConfig';

type Spec = [string, string, string, string];
type Monitor = [Spec, unknown[], Record<string, { deepUnpack(): unknown }>];
type Logical = [number, number, number, number, boolean, Spec[], unknown];

export class DisplayTurn {
  /** Clockwise degrees: 0, 90, 180 or 270. */
  turned = 0;

  readonly #bus: Gio.DBusConnection | null;
  readonly #changed: () => void;

  constructor(bus: Gio.DBusConnection | null, changed: () => void) {
    this.#bus = bus;
    this.#changed = changed;
    bus?.signal_subscribe(NAME, NAME, 'MonitorsChanged', PATH, null, Gio.DBusSignalFlags.NONE, () => {
      void this.refresh();
    });
  }

  async refresh(): Promise<void> {
    if (!this.#bus) return;
    try {
      const reply = await call(this.#bus, NAME, PATH, NAME, 'GetCurrentState');
      const [, monitors, logical] = reply.deepUnpack() as unknown as [number, Monitor[], Logical[]];
      const builtin = new Set(
        monitors
          .filter(([, , p]) => p['is-builtin']?.deepUnpack() === true)
          .map(([[connector]]) => connector),
      );
      const screens: Screen[] = logical.map(([, , , transform, primary, specs]) => ({
        transform,
        primary,
        builtin: specs.some(([connector]) => builtin.has(connector)),
      }));
      const turned = screenTurn(screens);
      if (turned === this.turned) return;
      this.turned = turned;
      this.#changed();
    } catch (error) {
      console.debug(`the screen's turn is not known: ${error}`);
    }
  }
}
