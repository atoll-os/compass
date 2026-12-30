"""A private desktop for the window: a session and a system bus of their own, a headless mutter, and stand-ins for
iio-sensor-proxy and GeoClue made with python-dbusmock. Nothing reaches the person's own session or sensors."""

import ctypes
import os
import re
import signal
import subprocess
import sys
import tempfile
import time

import dbus
import dbusmock
import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APP = "eu.jumplink.Compass"
SENSOR = "net.hadess.SensorProxy"
SENSOR_PATH = "/net/hadess/SensorProxy/Compass"
SENSOR_IF = SENSOR + ".Compass"
GEO = "org.freedesktop.GeoClue2"
CLIENT_PATH = "/org/freedesktop/GeoClue2/Client/1"
MOCK = "org.freedesktop.DBus.Mock"
DISPLAY = "org.gnome.Mutter.DisplayConfig"
DISPLAY_PATH = "/org/gnome/Mutter/DisplayConfig"


def die_with_parent():
    """In a child: end when the test does, however that ends (PR_SET_PDEATHSIG)."""
    ctypes.CDLL(None).prctl(1, signal.SIGKILL)


SYSTEM_BUS = """<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN"
 "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>system</type><listen>unix:path={path}</listen><policy context="default">
<allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>"""


def wait(what, check, seconds=8):
    """Until check() is true; its value."""
    end = time.time() + seconds
    while True:
        try:
            value = check()
        except (GLib.Error, dbus.DBusException, AttributeError):
            value = None  # the app is changing its widgets, or not there yet
        if value:
            return value
        if time.time() > end:
            raise AssertionError(f"not within {seconds} s: {what}")
        time.sleep(0.05)


def _libexec(name):
    places = ["/usr/libexec/", "/usr/libexec/at-spi2-core/", "/usr/lib/at-spi2-core/"]
    return next((p + name for p in places if os.path.exists(p + name)), name)

KEYS = {"Tab": 0xFF09, "Return": 0xFF0D, "Escape": 0xFF1B, "Control": 0xFFE3, "Shift": 0xFFE1, "space": 0x20, "d": 0x64}


class Desktop:
    def __init__(self, size="400x780", scale=1):
        self.dir = tempfile.TemporaryDirectory(prefix="compass-test-", ignore_cleanup_errors=True)
        self.children = []
        self.app = None
        self.keyboard = None
        # the accessibility bus listens at a fixed place in here: without this it would take the person's away
        runtime = os.path.join(self.dir.name, "run")
        os.mkdir(runtime, 0o700)
        os.environ["XDG_RUNTIME_DIR"] = runtime
        self.log = os.path.join(self.dir.name, "app.log")
        bus = os.path.join(self.dir.name, "system-bus")
        with open(bus + ".conf", "w") as f:
            f.write(SYSTEM_BUS.format(path=bus))
        os.environ["DBUS_SYSTEM_BUS_ADDRESS"] = "unix:path=" + bus
        self._start(["dbus-daemon", "--nofork", "--config-file=" + bus + ".conf"], "bus.log")
        wait("the system bus", lambda: os.path.exists(bus))
        self.system = dbusmock.DBusTestCase.get_dbus(system_bus=True)
        self.session = dbus.SessionBus()
        # started here and not by the bus: SELinux on Fedora refuses that on a bus inside another session
        self._start([_libexec("at-spi-bus-launcher"), "--launch-immediately"], "a11y.log")
        wait("the accessibility bus", lambda: self.session.name_has_owner("org.a11y.Bus"))
        address = str(self.session.get_object("org.a11y.Bus", "/org/a11y/bus").GetAddress(dbus_interface="org.a11y.Bus"))
        assert runtime in address, f"not a bus of our own: {address}"
        self._start([_libexec("at-spi2-registryd")], "a11y.log", DBUS_SESSION_BUS_ADDRESS=address, AT_SPI_BUS_ADDRESS=address)
        self.wayland = f"compass-test-{os.getpid()}"
        self.mutter = self._start(
            ["mutter", "--headless", "--wayland", "--no-x11", f"--wayland-display={self.wayland}", "--virtual-monitor", size],
            "mutter.log",
        )
        wait("mutter", lambda: self.session.name_has_owner(DISPLAY), 20)
        if scale != 1:
            self.screen(scale=scale)

    def _start(self, command, log, **env):
        out = open(os.path.join(self.dir.name, log), "a")
        child = subprocess.Popen(command, stdout=out, stderr=out, env={**os.environ, **env}, preexec_fn=die_with_parent)
        self.children.append(child)
        return child

    def close(self):
        self.quit()
        for child in reversed(self.children):
            child.terminate()
        for child in self.children:
            try:
                child.wait(5)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
        self.dir.cleanup()

    # ── the services ──

    def _service(self, name, path, iface):
        child = self._start([sys.executable, "-m", "dbusmock", "--system", name, path, iface], "mock.log")
        wait(name, lambda: self.system.name_has_owner(name))
        return child

    def sensor(self, has=True, heading=-1.0, claim="", accuracy=None):
        """iio-sensor-proxy; `claim` is what ClaimCompass runs. Without `accuracy` it is one that has no such property."""
        child = self._service(SENSOR, "/net/hadess/SensorProxy", SENSOR)
        root = dbus.Interface(self.system.get_object(SENSOR, "/net/hadess/SensorProxy"), MOCK)
        root.AddObject(
            SENSOR_PATH,
            SENSOR_IF,
            dbus.Dictionary(
                {
                    "HasCompass": dbus.Boolean(has),
                    "CompassHeading": dbus.Double(heading),
                    **({} if accuracy is None else {"CompassAccuracy": dbus.Int32(accuracy)}),
                },
                signature="sv",
            ),
            [("ClaimCompass", "", "", claim), ("ReleaseCompass", "", "", "")],
        )
        self.compass = self.system.get_object(SENSOR, SENSOR_PATH)
        return child

    def late_sensor(self, heading, accuracy=-1):
        """One that answers the claim with the first reading; `measure` is a reading."""
        script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "late_sensor.py")
        self._start([sys.executable, "-B", script, SENSOR, SENSOR_PATH, SENSOR_IF, str(heading), str(accuracy)], "mock.log")
        wait(SENSOR, lambda: self.system.name_has_owner(SENSOR))
        self.late = dbus.Interface(self.system.get_object(SENSOR, SENSOR_PATH, introspect=False), "test.Late")

    def measure(self, heading, accuracy=-1):
        self.late.Measure(dbus.Double(heading), dbus.Int32(accuracy))

    def turn_to(self, heading, accuracy=None):
        values = {"CompassHeading": dbus.Double(heading)}
        if accuracy is not None:
            values["CompassAccuracy"] = dbus.Int32(accuracy)
        self.compass.UpdateProperties(SENSOR_IF, dbus.Dictionary(values, signature="sv"), dbus_interface=MOCK)

    def calls(self):
        """The claims and releases so far, in order."""
        return [str(name)[:-7] for _, name, _ in self.compass.GetCalls(dbus_interface=MOCK)]

    def geoclue(self, latitude=52.520008, longitude=13.404954, accuracy=20.0, altitude=38.0, denied=False):
        child = self._service(GEO, "/org/freedesktop/GeoClue2/Manager", GEO + ".Manager")
        manager = dbus.Interface(self.system.get_object(GEO, "/org/freedesktop/GeoClue2/Manager"), MOCK)
        manager.AddMethod("", "CreateClient", "", "o", f'ret = dbus.ObjectPath("{CLIENT_PATH}")')
        manager.AddMethod("", "DeleteClient", "o", "", "")
        place = "/org/freedesktop/GeoClue2/Client/1/Location/1"
        start = (
            'raise dbus.exceptions.DBusException("no", name="org.freedesktop.DBus.Error.AccessDenied")'
            if denied
            else f'self.EmitSignal("{GEO}.Client", "LocationUpdated", "oo", [dbus.ObjectPath("/"), dbus.ObjectPath("{place}")])'
        )
        manager.AddObject(
            CLIENT_PATH,
            GEO + ".Client",
            dbus.Dictionary(
                {"DesktopId": "", "RequestedAccuracyLevel": dbus.UInt32(0), "Active": False}, signature="sv"
            ),
            [("Start", "", "", start), ("Stop", "", "", "")],
        )
        manager.AddObject(
            place,
            GEO + ".Location",
            dbus.Dictionary(
                {
                    "Latitude": dbus.Double(latitude),
                    "Longitude": dbus.Double(longitude),
                    "Accuracy": dbus.Double(accuracy),
                    "Altitude": dbus.Double(altitude),
                },
                signature="sv",
            ),
            [],
        )
        self.manager = self.system.get_object(GEO, "/org/freedesktop/GeoClue2/Manager")
        self.client = self.system.get_object(GEO, CLIENT_PATH)
        return child

    def located(self):
        """The calls to GeoClue's manager so far."""
        return [str(name) for _, name, _ in self.manager.GetCalls(dbus_interface=MOCK)]

    # ── the screen ──

    def screen(self, transform=0, scale=1.0):
        config = dbus.Interface(self.session.get_object(DISPLAY, DISPLAY_PATH), DISPLAY)
        serial, monitors, _, _ = config.GetCurrentState()
        (connector, *_), modes, _ = monitors[0]
        config.ApplyMonitorsConfig(
            serial,
            dbus.UInt32(1),
            dbus.Array(
                [
                    (
                        0,
                        0,
                        dbus.Double(scale),
                        dbus.UInt32(transform),
                        True,
                        dbus.Array([(connector, modes[0][0], dbus.Dictionary({}, signature="sv"))], signature="(ssa{sv})"),
                    )
                ],
                signature="(iiduba(ssa{sv}))",
            ),
            dbus.Dictionary({}, signature="sv"),
        )

    def _portal(self):
        """GTK takes the desktop's settings from the portal alone: {"org.freedesktop.appearance": {"contrast": …}}."""
        name, iface = "org.freedesktop.portal.Desktop", "org.freedesktop.portal.Settings"
        self._start(
            [sys.executable, "-m", "dbusmock", "--session", name, "/org/freedesktop/portal/desktop", iface], "mock.log"
        )
        wait("the portal", lambda: self.session.name_has_owner(name))
        portal = dbus.Interface(self.session.get_object(name, "/org/freedesktop/portal/desktop"), MOCK)

        def value(v):
            kind = {bool: "Boolean", int: "UInt32", float: "Double", str: "String"}[type(v)]
            return f"dbus.{kind}({v!r}, variant_level=level)"

        groups = ", ".join(
            f"{group!r}: dbus.Dictionary({{" + ", ".join(f"{k!r}: {value(v)}" for k, v in keys.items()) + "}, signature='sv')"
            for group, keys in self.settings.items()
        )
        code = f"level = 1\nevery = dbus.Dictionary({{{groups}}}, signature='sa{{sv}}')\n"
        missing = "raise dbus.exceptions.DBusException('no', name='org.freedesktop.portal.Error.NotFound')"
        one = code + f"if args[1] not in every.get(args[0], {{}}): {missing}\nret = every[args[0]][args[1]]"
        portal.AddProperty(iface, "version", dbus.UInt32(2))
        portal.AddMethod(iface, "ReadAll", "as", "a{sa{sv}}", code + "ret = every")
        portal.AddMethod(iface, "ReadOne", "ss", "v", one)
        # the old Read wraps its answer twice
        portal.AddMethod(iface, "Read", "ss", "v", one.replace("level = 1", "level = 2", 1))

    # ── the app ──

    def start(self, size="360x740", language="en_US.UTF-8", settings=None, **env):
        self.settings = settings or {}
        if self.settings:
            self._portal()
            env["GDK_DEBUG"] = "portals"
        self.app = self._start(
            os.environ.get("COMPASS_COMMAND", f"gjsify run {ROOT}/dist/compass.gjs.mjs").split(),
            "app.log",
            WAYLAND_DISPLAY=self.wayland,
            GDK_BACKEND="wayland",
            GSETTINGS_BACKEND="memory",
            GIO_USE_VFS="local",
            XDG_CONFIG_HOME=os.path.join(self.dir.name, "config"),
            LANG=language,
            LC_ALL=language,
            LANGUAGE="",
            COMPASS_WINDOW_SIZE=size,
            COMPASS_TRACE="1",
            **env,
        )
        self.window = wait("the window", self._window, 20)

    def _window(self):
        for i in range(Atspi.get_desktop(0).get_child_count()):
            app = Atspi.get_desktop(0).get_child_at_index(i)
            if app and app.get_process_id() and app.get_child_count():
                window = app.get_child_at_index(0)
                if window.get_name() in ("Compass", "Kompass"):
                    return window
        return None

    def quit(self):
        if self.app and self.app.poll() is None:
            self.do("close")
            try:
                self.app.wait(5)
            except subprocess.TimeoutExpired as late:
                raise AssertionError("the app does not end") from late

    def do(self, action):
        """One of the window's actions, over D-Bus as a launcher would."""
        path = "/" + APP.replace(".", "/") + "/window/1"
        window = dbus.Interface(self.session.get_object(APP, path), "org.gtk.Actions")
        window.Activate(action, dbus.Array([], signature="v"), dbus.Dictionary({}, signature="sv"))

    def output(self):
        with open(self.log) as f:
            return f.read()

    def drawn(self):
        return int(re.findall(r"trace drawn=(\d+)", self.output())[-1])

    def shown(self):
        return float(re.findall(r"shown=([\d.]+)", self.output())[-1])

    # ── the keyboard ──

    def key(self, *names):
        """Press keys together, through mutter: they reach whatever has the focus."""
        if not self.keyboard:
            name = "org.gnome.Mutter.RemoteDesktop"
            remote = dbus.Interface(self.session.get_object(name, "/" + name.replace(".", "/")), name)
            self.keyboard = dbus.Interface(self.session.get_object(name, remote.CreateSession()), name + ".Session")
            self.keyboard.Start()
        for down, order in ((True, names), (False, names[::-1])):
            for key in order:
                self.keyboard.NotifyKeyboardKeysym(dbus.UInt32(KEYS[key]), down)
        time.sleep(0.1)

    def focused(self):
        """Name and role of what has the focus."""
        for node in self.nodes():
            if node.get_state_set().contains(Atspi.StateType.FOCUSED):
                return node.get_name(), node.get_role_name()
        return None

    # ── what a screen reader finds ──

    def nodes(self, node=None):
        node = node or self.window
        if node.get_state_set().contains(Atspi.StateType.SHOWING):
            yield node
            for i in range(node.get_child_count()):
                child = node.get_child_at_index(i)
                if child:
                    yield from self.nodes(child)

    def find(self, name, role=None):
        for node in self.nodes():
            if node.get_name() == name and (role is None or node.get_role_name() == role):
                return node
        return None

    def names(self):
        return [n.get_name() for n in self.nodes() if n.get_name()]

    def text(self, text, seconds=8):
        """Wait until a text is on the screen."""
        try:
            return wait(text, lambda: any(text in name for name in self.names()), seconds)
        except AssertionError as error:
            raise AssertionError(f"{error}; there is: {self.names()}") from None

    def press(self, name):
        node = wait(name, lambda: self.find(name))
        assert node.get_action_iface() and node.do_action(0), f"{name} cannot be pressed"
