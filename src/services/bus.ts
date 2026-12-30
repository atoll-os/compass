/** D-Bus calls as promises. */
import Gio from 'gi://Gio?version=2.0';
import GLib from 'gi://GLib?version=2.0';

/** No limit: iio-sensor-proxy answers a claim only with the sensor's first reading. */
export const FOREVER = 0x7fffffff;

export interface CallOptions {
  timeoutMs?: number;
  cancellable?: Gio.Cancellable | null;
}

export function call(
  bus: Gio.DBusConnection,
  name: string,
  path: string,
  iface: string,
  method: string,
  parameters: GLib.Variant | null = null,
  { timeoutMs = 10_000, cancellable = null }: CallOptions = {},
): Promise<GLib.Variant> {
  return new Promise((resolve, reject) => {
    bus.call(
      name,
      path,
      iface,
      method,
      parameters,
      null,
      Gio.DBusCallFlags.NONE,
      timeoutMs,
      cancellable,
      (_source, result) => {
        try {
          resolve(bus.call_finish(result));
        } catch (error) {
          reject(error);
        }
      },
    );
  });
}

const PROPERTIES = 'org.freedesktop.DBus.Properties';

export async function getAll(
  bus: Gio.DBusConnection,
  name: string,
  path: string,
  iface: string,
): Promise<Record<string, GLib.Variant>> {
  const reply = await call(bus, name, path, PROPERTIES, 'GetAll', new GLib.Variant('(s)', [iface]));
  return (reply.deepUnpack() as [Record<string, GLib.Variant>])[0];
}

export async function setProperty(
  bus: Gio.DBusConnection,
  name: string,
  path: string,
  iface: string,
  property: string,
  value: GLib.Variant,
): Promise<void> {
  await call(bus, name, path, PROPERTIES, 'Set', new GLib.Variant('(ssv)', [iface, property, value]));
}

/** Follow the changes of an interface's properties. Returns the id for `signal_unsubscribe`. */
export function onProperties(
  bus: Gio.DBusConnection,
  name: string,
  path: string,
  iface: string,
  changed: (properties: Record<string, GLib.Variant>) => void,
): number {
  return bus.signal_subscribe(
    name,
    PROPERTIES,
    'PropertiesChanged',
    path,
    iface,
    Gio.DBusSignalFlags.NONE,
    (_bus, _sender, _path, _iface, _signal, parameters) => {
      changed((parameters.deepUnpack() as [string, Record<string, GLib.Variant>, string[]])[1]);
    },
  );
}

export type Failure = 'missing' | 'denied' | 'cancelled' | 'other';

export function failureOf(error: unknown): Failure {
  if (!(error instanceof GLib.Error)) return 'other';
  if (error.matches(Gio.io_error_quark(), Gio.IOErrorEnum.CANCELLED)) return 'cancelled';
  const is = (code: number) => error.matches(Gio.dbus_error_quark(), code);
  if (is(Gio.DBusError.ACCESS_DENIED) || is(Gio.DBusError.AUTH_FAILED)) return 'denied';
  if (is(Gio.DBusError.SERVICE_UNKNOWN) || is(Gio.DBusError.NAME_HAS_NO_OWNER)) return 'missing';
  return 'other';
}
