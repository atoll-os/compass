/**
 * The position from GeoClue, only while somebody asked for it. It stays in memory: nothing is written or sent.
 * The desktop asks the person the first time and keeps the answer (Settings, Privacy, Location).
 */
import Gio from 'gi://Gio?version=2.0';
import GLib from 'gi://GLib?version=2.0';

import { altitudeOf, type Fix } from '../core/position.ts';
import { call, failureOf, getAll, onProperties, setProperty } from './bus.ts';

const NAME = 'org.freedesktop.GeoClue2';
const MANAGER = '/org/freedesktop/GeoClue2/Manager';
const CLIENT = 'org.freedesktop.GeoClue2.Client';
const LOCATION = 'org.freedesktop.GeoClue2.Location';

/** GClueAccuracyLevel. Declination changes by a fraction of a degree across a city. */
export const CITY = 4;
export const EXACT = 8;

export type LocationState = 'off' | 'searching' | 'found' | 'denied' | 'missing' | 'failed';

export class Location {
  state: LocationState = 'off';
  fix: Fix | null = null;

  #level = 0;
  /** Counts the starts, so that the answers to an earlier one are ignored. */
  #run = 0;
  #bus: Gio.DBusConnection | null = null;
  #client: string | null = null;
  #signals: number[] = [];
  readonly #appId: string;
  readonly #changed: () => void;

  constructor(appId: string, changed: () => void) {
    this.#appId = appId;
    this.#changed = changed;
  }

  /** 0 stops. The last fix stays, so that the declination does not need another. */
  want(level: number): void {
    if (level === this.#level) return;
    this.#stop();
    this.#level = level;
    if (level > 0) void this.#start(level);
    else if (this.state === 'searching') this.#set('off');
  }

  /** Try again after a refusal. */
  retry(): void {
    this.#stop();
    this.#level = 0;
  }

  async #start(level: number): Promise<void> {
    const run = ++this.#run;
    this.#set('searching');
    try {
      const bus = (this.#bus ??= Gio.bus_get_sync(Gio.BusType.SYSTEM, null));
      const reply = await call(bus, NAME, MANAGER, 'org.freedesktop.GeoClue2.Manager', 'CreateClient');
      const [client] = reply.deepUnpack() as [string];
      if (run !== this.#run) return this.#drop(client);
      this.#client = client;
      this.#signals = [
        bus.signal_subscribe(
          NAME,
          CLIENT,
          'LocationUpdated',
          client,
          null,
          Gio.DBusSignalFlags.NONE,
          (_bus, _sender, _path, _iface, _signal, parameters) => {
            const [, path] = parameters.deepUnpack() as [string, string];
            void this.#read(run, path);
          },
        ),
        // taken away in the settings while it runs
        onProperties(bus, NAME, client, CLIENT, ({ Active }) => {
          if (run === this.#run && Active?.deepUnpack() === false) this.#set('denied');
        }),
      ];
      await setProperty(bus, NAME, client, CLIENT, 'DesktopId', new GLib.Variant('s', this.#appId));
      await setProperty(bus, NAME, client, CLIENT, 'RequestedAccuracyLevel', new GLib.Variant('u', level));
      // the desktop may be asking the person: that takes as long as it takes
      await call(bus, NAME, client, CLIENT, 'Start', null, { timeoutMs: 0x7fffffff });
    } catch (error) {
      if (run !== this.#run) return;
      const failure = failureOf(error);
      console.warn(`no position: ${error}`);
      this.#stop();
      this.#set(failure === 'denied' || failure === 'missing' ? failure : 'failed');
    }
  }

  async #read(run: number, path: string): Promise<void> {
    try {
      const at = await getAll(this.#bus!, NAME, path, LOCATION);
      if (run !== this.#run) return;
      const number = (key: string) => at[key]?.deepUnpack() as number;
      this.fix = {
        latitude: number('Latitude'),
        longitude: number('Longitude'),
        accuracy: number('Accuracy'),
        altitude: altitudeOf(number('Altitude')),
      };
      this.state = 'found';
      this.#changed();
    } catch (error) {
      // the next update brings another path
      console.debug(`${path}: ${error}`);
    }
  }

  #stop(): void {
    this.#run++;
    for (const id of this.#signals) this.#bus?.signal_unsubscribe(id);
    this.#signals = [];
    if (this.#client) this.#drop(this.#client);
    this.#client = null;
  }

  /** Deleting a client stops it. */
  #drop(client: string): void {
    call(
      this.#bus!,
      NAME,
      MANAGER,
      'org.freedesktop.GeoClue2.Manager',
      'DeleteClient',
      new GLib.Variant('(o)', [client]),
    ).catch((error) => console.debug(`DeleteClient: ${error}`));
  }

  #set(state: LocationState): void {
    if (state === this.state) return;
    this.state = state;
    this.#changed();
  }
}
