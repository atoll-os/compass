"""iio-sensor-proxy as it is (3.8, 3.9): without a claim it gives the last heading, however old, and it answers the
first claim only with the first reading. dbusmock cannot answer late. measure() is a reading."""

import dbus
import dbus.mainloop.glib
import dbus.service
import sys
from gi.repository import GLib

NAME, PATH, IFACE = sys.argv[1:4]


class Compass(dbus.service.Object):
    heading, accuracy = float(sys.argv[4]), int(sys.argv[5])
    claims = 0
    waiting = None

    def values(self):
        return dbus.Dictionary(
            {"CompassHeading": dbus.Double(self.heading), "CompassAccuracy": dbus.Int32(self.accuracy)},
            signature="sv",
        )

    @dbus.service.method(dbus.PROPERTIES_IFACE, in_signature="s", out_signature="a{sv}")
    def GetAll(self, _iface):
        return {"HasCompass": dbus.Boolean(True), **self.values()}

    @dbus.service.signal(dbus.PROPERTIES_IFACE, signature="sa{sv}as")
    def PropertiesChanged(self, iface, changed, gone):
        pass

    @dbus.service.method(IFACE, async_callbacks=("done", "_failed"))
    def ClaimCompass(self, done, _failed):
        self.claims += 1
        self.waiting = done

    @dbus.service.method(IFACE)
    def ReleaseCompass(self):
        self.waiting = None

    @dbus.service.method("test.Late", out_signature="i")
    def Claims(self):
        return self.claims

    @dbus.service.method("test.Late", in_signature="di")
    def Measure(self, heading, accuracy):
        # as the service does: the change first, and only when there is one, then the claim's answer
        if (heading, accuracy) != (self.heading, self.accuracy):
            self.heading, self.accuracy = heading, accuracy
            self.PropertiesChanged(IFACE, self.values(), dbus.Array([], signature="s"))
        if self.waiting:
            self.waiting()
            self.waiting = None


dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
bus = dbus.SystemBus()
compass = Compass(bus, PATH)
name = dbus.service.BusName(NAME, bus)
GLib.MainLoop().run()
