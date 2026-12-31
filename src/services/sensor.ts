/**
 * The heading from iio-sensor-proxy (net.hadess.SensorProxy.Compass on the system bus).
 *
 * CompassHeading is where the device's top edge points, in degrees clockwise from magnetic north, or -1. The
 * sensor runs only while somebody holds a claim, so this holds one only while it is wanted. Without one the
 * service goes on giving the last heading, however old, or 0 after its start: nothing counts before it has
 * answered the claim, which it does with the first reading.
 *
 * CompassAccuracy is how far the sensor trusts it, 0 (not at all) to 3, or -1. Not every service has it.
 */
import Gio from 'gi://Gio?version=2.0';
import GLib from 'gi://GLib?version=2.0';

import { normalize } from '../core/angles.ts';
import { call, failureOf, FOREVER, getAll, onProperties } from './bus.ts';

const NAME = 'net.hadess.SensorProxy';
const PATH = '/net/hadess/SensorProxy/Compass';
const IFACE = 'net.hadess.SensorProxy.Compass';

/** A claim and its release are at least this far apart: some versions crash on a quick claim, release, claim. */
const PACE_MS = 1000;
/** After an error, ask again this often while the readings are wanted: the service may only just have started. */
const RETRY_MS = 5000;

export type SensorState = 'no-service' | 'no-sensor' | 'denied' | 'failed' | 'waiting' | 'reading';

export class CompassSensor {
  state: SensorState = 'waiting';

  #bus: Gio.DBusConnection | null = null;
  #wanted = false;
  #watch = 0;
  #signal = 0;
  /** Null until the service has said it. */
  #has: boolean | null = null;
  #there = false;
  #claim: Gio.Cancellable | null = null;
  /** The claim is answered: what the service says from now on was measured for it. */
  #live = false;
  #changedAt = -Infinity;
  #timer = 0;
  #retry = 0;

  readonly #onState: (state: SensorState) => void;
  readonly #onHeading: (heading: number) => void;
  readonly #onAccuracy: (accuracy: number | null) => void;

  /** `onAccuracy` comes before the heading it belongs to; null is unknown. */
  constructor(
    onState: (state: SensorState) => void,
    onHeading: (heading: number) => void,
    onAccuracy: (accuracy: number | null) => void,
  ) {
    this.#onState = onState;
    this.#onHeading = onHeading;
    this.#onAccuracy = onAccuracy;
  }

  /** Whether the readings are wanted: true while the window can be seen. */
  want(wanted: boolean): void {
    if (wanted === this.#wanted) return;
    this.#wanted = wanted;
    if (wanted && !this.#watch) this.#connect();
    this.#settle();
  }

  /** Let go at once, for the end of the app. */
  close(): void {
    this.#wanted = false;
    if (this.#timer) GLib.source_remove(this.#timer);
    if (this.#retry) GLib.source_remove(this.#retry);
    this.#timer = 0;
    this.#retry = 0;
    if (this.#claim) this.#release();
    if (this.#bus && this.#signal) this.#bus.signal_unsubscribe(this.#signal);
    if (this.#watch) Gio.bus_unwatch_name(this.#watch);
    this.#signal = 0;
    this.#watch = 0;
  }

  #connect(): void {
    try {
      this.#bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, null);
    } catch (error) {
      console.warn(`no system bus: ${error}`);
      this.#set('no-service');
      return;
    }
    this.#signal = onProperties(this.#bus, NAME, PATH, IFACE, (changed) => this.#read(changed));
    this.#watch = Gio.bus_watch_name_on_connection(
      this.#bus,
      NAME,
      Gio.BusNameWatcherFlags.AUTO_START,
      () => void this.#appeared(),
      () => {
        this.#there = false;
        this.#has = null;
        this.#drop();
        this.#set('no-service');
      },
    );
  }

  async #appeared(): Promise<void> {
    this.#there = true;
    this.#set('waiting');
    // the claim does not wait for this: an unpatched service tells only those who claimed that a sensor came
    this.#settle();
    try {
      this.#read(await getAll(this.#bus!, NAME, PATH, IFACE));
    } catch (error) {
      if (failureOf(error) !== 'missing') this.#fail(error);
    }
  }

  #read(properties: Record<string, GLib.Variant>): void {
    const has = properties.HasCompass?.deepUnpack();
    if (typeof has === 'boolean') {
      const before = this.#has;
      this.#has = has;
      if (!has) this.#set('no-sensor');
      else if (before === false) this.#set('waiting');
    }
    if (!this.#live || this.#has === false) return;
    const accuracy = properties.CompassAccuracy?.deepUnpack();
    if (typeof accuracy === 'number') this.#onAccuracy(accuracy < 0 ? null : accuracy);
    const heading = properties.CompassHeading?.deepUnpack();
    if (typeof heading !== 'number' || !(heading >= 0)) return;
    this.#set('reading');
    this.#onHeading(normalize(heading));
  }

  /** Bring the claim in line with what is wanted, not faster than the pace. */
  #settle(): void {
    if (this.#timer || !this.#there || this.#wanted === (this.#claim !== null)) return;
    const wait = this.#changedAt + PACE_MS - now();
    if (wait > 0) {
      this.#timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.ceil(wait), () => {
        this.#timer = 0;
        this.#settle();
        return GLib.SOURCE_REMOVE;
      });
      return;
    }
    this.#changedAt = now();
    if (this.#wanted) void this.#take();
    else {
      this.#release();
      // the last reading grows old from here
      if (this.state === 'reading') this.#set('waiting');
    }
  }

  async #take(): Promise<void> {
    const claim = new Gio.Cancellable();
    this.#claim = claim;
    if (this.#has !== false && this.state !== 'failed' && this.state !== 'denied') this.#set('waiting');
    try {
      await call(this.#bus!, NAME, PATH, IFACE, 'ClaimCompass', null, {
        timeoutMs: FOREVER,
        cancellable: claim,
      });
      // a phone that has not moved since sends no change: ask once
      if (this.#claim !== claim) return;
      this.#live = true;
      if (this.state === 'failed' || this.state === 'denied') this.#set('waiting');
      this.#read(await getAll(this.#bus!, NAME, PATH, IFACE));
    } catch (error) {
      if (this.#claim !== claim) return;
      this.#drop();
      if (failureOf(error) !== 'missing') this.#fail(error);
    }
  }

  #drop(): void {
    this.#claim?.cancel();
    this.#claim = null;
    this.#live = false;
  }

  #release(): void {
    this.#drop();
    // no answer wanted: when the service is gone, so is the claim
    call(this.#bus!, NAME, PATH, IFACE, 'ReleaseCompass').catch((error) =>
      console.debug(`ReleaseCompass: ${error}`),
    );
  }

  #fail(error: unknown): void {
    console.warn(`the compass cannot be read: ${error}`);
    this.#set(failureOf(error) === 'denied' ? 'denied' : 'failed');
    this.#retry ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, RETRY_MS, () => {
      this.#retry = 0;
      if (this.#wanted && this.#there && this.state !== 'reading') {
        this.#drop();
        this.#settle();
      }
      return GLib.SOURCE_REMOVE;
    });
  }

  #set(state: SensorState): void {
    if (state === this.state) return;
    this.state = state;
    this.#onState(state);
  }
}

export function now(): number {
  return GLib.get_monotonic_time() / 1000;
}
