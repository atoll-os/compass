"""window_test.py NAME: one test of the window; --list names them. run.sh runs them all."""

import os
import sys
import time
import traceback

from harness import SENSOR_IF, Atspi, Desktop, GLib, wait

TESTS = {}


def test(function):
    TESTS[function.__name__] = function
    return function


@test
def reading(d):
    """The heading as a screen reader and the eye get it; the sensor is let go at the end."""
    d.sensor()
    d.start()
    d.text("Waiting for the first reading")
    assert d.find("Compass, waiting for the sensor"), d.names()
    d.turn_to(315.2)
    d.text("North-West, 315 degrees")
    d.text("Magnetic north")
    d.turn_to(359.8)
    d.text("North, 0 degrees")
    wait("the dial to arrive", lambda: abs(d.shown() - 359.8) < 0.15)
    d.quit()
    assert d.calls() == ["Claim", "Release"], d.calls()


@test
def old_value(d):
    """A phone that lies still sends no change after the claim: the value that is there once it is answered counts."""
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")


def stays_silent(d, seconds=1.5):
    """No direction anywhere, all the time."""
    end = time.time() + seconds
    while time.time() < end:
        told = [n for n in d.names() if "degrees" in n or "°" in n]
        assert not told, told
        time.sleep(0.05)


@test
def stale(d):
    """The heading of before, or the 0 after a start of the service, is no direction: not at the start, not when the
    window comes back."""
    d.late_sensor(292.29, 3)
    d.start()
    wait("the claim", lambda: d.late.Claims() == 1)
    stays_silent(d)
    d.text("Waiting for the first reading")
    d.measure(90.0, 3)
    d.text("East, 90 degrees")
    d.do("test-minimize")
    time.sleep(2.5)  # past the pace of the claims
    d.do("test-present")
    d.window = wait("the window again", d._window)
    wait("another claim", lambda: d.late.Claims() == 2)
    stays_silent(d)
    # a phone that lies as before sends the same value, so no change
    d.measure(90.0, 3)
    d.text("East, 90 degrees")


@test
def unreliable(d):
    """Accuracy 0: no direction, but how to get one; the direction comes back with a better one."""
    heard = []
    listener = Atspi.EventListener.new(lambda event: heard.append(event.any_data))
    listener.register("object:announcement")
    d.late_sensor(0.0)
    d.start()
    wait("the claim", lambda: d.late.Claims() == 1)
    d.measure(2.0, 0)
    d.text("Direction Unknown")
    d.text("lying figure of eight")
    for heading in (3.0, 1.0, 2.0):
        d.measure(heading, 0)
        stays_silent(d, 0.4)
    assert d.find("Direction unknown, the compass needs to be calibrated"), d.names()
    assert not d.find("Mark Direction").get_state_set().contains(Atspi.StateType.SENSITIVE)
    before = d.drawn()
    time.sleep(1)
    assert d.drawn() > before + 10, "the figure of eight does not move"
    d.measure(200.0, 3)
    d.text("South, 200 degrees")
    assert not any("Direction Unknown" in n or "figure of eight" in n for n in d.names()), d.names()
    time.sleep(1.5)
    before = d.drawn()
    time.sleep(1)
    assert d.drawn() == before, "it goes on drawing"
    while GLib.MainContext.default().iteration(False):
        pass
    assert len(heard) == 2 and "Direction Unknown. Move the device" in heard[0] and heard[1] == "South, 200 degrees", heard


@test
def unreliable_still(d):
    """The figure of eight stands still when motion is to be reduced."""
    d.sensor(heading=2.0, accuracy=0)
    d.start(settings={"org.freedesktop.appearance": {"reduced-motion": 1}})
    d.text("Direction Unknown")
    time.sleep(0.6)
    before = d.drawn()
    time.sleep(1)
    assert d.drawn() == before, f"{d.drawn() - before} frames"


@test
def imprecise(d):
    """Accuracy 1 has a hint beside the direction, 2 and 3 have none, not even when the needle swings."""
    hint = lambda: any("The direction is imprecise" in n for n in d.names())
    d.sensor(heading=90.0, accuracy=1)
    d.start()
    d.text("The direction is imprecise")
    d.text("East, 90 degrees")
    d.turn_to(180.0, 2)
    d.text("South, 180 degrees")
    wait("the hint to go", lambda: not hint())
    for i in range(16):
        d.turn_to(90.0 if i % 2 else 150.0, 2 + i % 2)
        time.sleep(0.1)
    assert not hint() and not any("needle jumps" in n for n in d.names()), d.names()


@test
def relapse(d):
    """A short relapse of the accuracy changes nothing; one that lasts does, also without another reading."""
    d.sensor(heading=90.0, accuracy=3)
    d.start()
    d.text("East, 90 degrees")
    for _ in range(4):
        d.turn_to(90.0, 0)
        end = time.time() + 0.8
        while time.time() < end:
            assert d.find("East, 90 degrees"), d.names()
        d.turn_to(90.0, 3)
        time.sleep(0.2)
    d.turn_to(90.0, 0)
    d.text("Direction Unknown", 4)


@test
def accuracy_unknown(d):
    """-1 is as good as no such property: the direction, and the hint only when the needle jumps."""
    d.sensor(heading=90.0, accuracy=-1)
    d.start()
    d.text("East, 90 degrees")
    assert not any("imprecise" in n for n in d.names()), d.names()
    for i in range(16):
        d.turn_to(90.0 if i % 2 else 150.0, -1)
        time.sleep(0.1)
    d.text("The needle jumps")


@test
def draws_only_changes(d):
    """No frame without a change, and none for noise."""
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    time.sleep(1.5)
    before = d.drawn()
    for i in range(10):
        d.turn_to(90.0 + (i % 2) * 0.2)
        time.sleep(0.1)
    time.sleep(0.4)
    assert d.drawn() == before, f"{d.drawn() - before} frames while nothing moved"
    d.turn_to(180.0)
    time.sleep(1.5)
    after = d.drawn()
    assert after - before > 10, "the dial jumped"
    time.sleep(1)
    assert d.drawn() == after, "it goes on drawing after it has arrived"


def one_step(d):
    """The dial goes there in one step."""
    d.text("East, 90 degrees")
    time.sleep(1.5)
    before = d.drawn()
    d.turn_to(180.0)
    d.text("South, 180 degrees")
    time.sleep(0.5)
    assert 1 <= d.drawn() - before <= 2, f"{d.drawn() - before} frames"
    assert d.shown() == 180.0


@test
def reduced_motion(d):
    d.sensor(heading=90.0)
    d.start(settings={"org.freedesktop.appearance": {"reduced-motion": 1}})
    one_step(d)


@test
def no_animations(d):
    d.sensor(heading=90.0)
    d.start(settings={"org.gnome.desktop.interface": {"enable-animations": False}})
    one_step(d)


@test
def only_while_seen(d):
    """The claim goes when the window cannot be seen, and comes back with it."""
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    d.do("test-minimize")
    wait("the release", lambda: d.calls() == ["Claim", "Release"], 15)
    d.do("test-present")
    d.window = wait("the window again", d._window)
    wait("another claim", lambda: d.calls() == ["Claim", "Release", "Claim"], 10)
    d.turn_to(180.0)
    d.text("South, 180 degrees")


@test
def turned_screen(d):
    """On its side the screen has another edge at the top."""
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    d.screen(transform=1)
    d.text("North, 0 degrees")
    d.screen(transform=3)
    d.text("South, 180 degrees")
    d.screen(transform=0)
    d.text("East, 90 degrees")


@test
def no_service(d):
    """And the service coming later."""
    d.start()
    d.text("No Sensor Service")
    d.sensor(heading=90.0)
    d.text("East, 90 degrees")


@test
def service_goes(d):
    child = d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    child.terminate()
    d.text("No Sensor Service")
    d.sensor(heading=180.0)
    d.text("South, 180 degrees")


@test
def no_sensor(d):
    """And the sensor being found later, which only those who claimed hear of."""
    d.sensor(has=False)
    d.start()
    d.text("No Compass Sensor")
    wait("a claim", lambda: d.calls() == ["Claim"])
    d.compass.UpdateProperties(
        SENSOR_IF, {"HasCompass": True, "CompassHeading": 180.0}, dbus_interface="org.freedesktop.DBus.Mock"
    )
    d.text("South, 180 degrees")


@test
def denied(d):
    d.sensor(
        claim='raise dbus.exceptions.DBusException("no", name="org.freedesktop.DBus.Error.AccessDenied")'
    )
    d.start()
    d.text("No Access to the Compass")


@test
def nothing_comes(d):
    d.sensor()
    d.start()
    d.text("No reading yet", 12)
    d.turn_to(90.0)
    d.text("East, 90 degrees")
    wait("the hint to go", lambda: not any("No reading yet" in n for n in d.names()))


@test
def true_north(d):
    """One position is enough, and the choice is kept, the position is not."""
    d.sensor(heading=90.0)
    d.geoclue(latitude=80.0, longitude=0.0)
    d.start()
    d.text("East, 90 degrees")
    assert d.located() == [], "asked for the position without being told to"
    d.press("True")
    d.text("True north, magnetic north is")
    wait("the heading by true north", lambda: not d.find("East, 90 degrees"))
    wait("GeoClue to be let go", lambda: d.located() == ["CreateClient", "DeleteClient"])
    d.press("Magnetic")
    d.text("East, 90 degrees")
    d.press("True")
    d.text("True north, magnetic north is")
    d.quit()
    config = os.path.join(d.dir.name, "config")
    files = {os.path.relpath(os.path.join(p, f), config): open(os.path.join(p, f)).read() for p, _, n in os.walk(config) for f in n}
    ours = {f: t for f, t in files.items() if "eu.jumplink.Compass" in f}
    assert list(ours.values()) == ["[compass]\ntrue-north=true\n"], files
    d.start()
    d.text("True north, magnetic north is")


@test
def true_north_denied(d):
    d.sensor(heading=90.0)
    d.geoclue(denied=True)
    d.start()
    d.text("East, 90 degrees")
    d.press("True")
    d.text("Location access is off")
    d.text("Magnetic north")
    assert d.find("East, 90 degrees")


@test
def position(d):
    d.sensor(heading=90.0)
    d.geoclue()
    d.start()
    d.text("East, 90 degrees")
    d.press("Show Position")
    d.text("52.520° N · 13.405° E")
    d.text("About 40 m")
    d.text("Rounded to about 100 m")
    assert not any("52.52000" in n for n in d.names())
    assert "DeleteClient" not in d.located()
    d.press("Hide Position")
    wait("GeoClue to be let go", lambda: d.located() == ["CreateClient", "DeleteClient"])


@test
def position_denied(d):
    d.sensor(heading=90.0)
    d.geoclue(denied=True)
    d.start()
    d.press("Show Position")
    d.text("Location access is off")
    d.text("East, 90 degrees")


@test
def no_geoclue(d):
    d.sensor(heading=90.0)
    d.start()
    d.press("Show Position")
    d.text("The location service is not installed")


@test
def mark(d):
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    d.press("Mark Direction")
    d.text("Marked 90°: Straight ahead")
    d.turn_to(50.0)
    d.text("Marked 90°: 40° to the right")
    d.do("mark")
    wait("the mark to go", lambda: not any("Marked 90" in n for n in d.names()))


@test
def keyboard(d):
    """Tab goes round the whole window; Space and Return on the dial keep the direction and let it go."""
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    seen = []
    for _ in range(12):
        d.key("Tab")
        seen.append(d.focused())
    print("Tab:", seen)
    names = [f[0] for f in seen if f]
    for name in ("Mark Direction", "Show Position"):
        assert name in names, f"Tab does not reach {name}: {seen}"
    dial = lambda: (d.focused() or ("", ""))[1] in ("image", "img", "graphic")
    for _ in range(12):
        if dial():
            break
        d.key("Tab")
    assert dial(), f"Tab does not reach the dial: {seen}"
    unmarked = lambda: not any("Marked 90" in n for n in d.names())
    for key in (("space",), ("Return",), ("Control", "d")):
        d.key(*key)
        d.text("Marked 90°: Straight ahead")
        d.key(*key)
        wait("the mark to go", unmarked)


@test
def needle_jumps(d):
    """The hint comes, and goes again without another reading."""
    d.sensor(heading=90.0)
    d.start()
    d.text("East, 90 degrees")
    for i in range(16):
        d.turn_to(90.0 if i % 2 else 150.0)
        time.sleep(0.1)
    d.text("The needle jumps")
    d.press("How")
    d.text("figure of eight")
    wait("the hint to go", lambda: not any("The needle jumps" in n for n in d.names()), 15)
    d.do("close")  # the dialog; the compass goes on
    d.turn_to(180.0)
    d.text("South, 180 degrees")
    assert d.calls() == ["Claim"], d.calls()


@test
def announced(d):
    """A screen reader says another of the eight points, not every degree."""
    heard = []
    listener = Atspi.EventListener.new(lambda event: heard.append(event.any_data))
    listener.register("object:announcement")

    def settle(seconds):
        end = time.time() + seconds
        while time.time() < end:
            GLib.MainContext.default().iteration(False)
            time.sleep(0.02)

    d.sensor(heading=90.0)
    d.start()
    settle(3)
    for heading in range(90, 110):
        d.turn_to(float(heading))
        settle(0.1)
    settle(3)
    assert heard == ["East, 90 degrees"], heard
    d.turn_to(180.0)
    settle(3)
    assert heard == ["East, 90 degrees", "South, 180 degrees"], heard


@test
def german(d):
    d.sensor(heading=95.0)
    d.start(language="de_DE.UTF-8")
    d.text("Osten, 95 Grad")
    d.text("Magnetischer Norden")


@test
def german_unreliable(d):
    d.sensor(heading=2.0, accuracy=0)
    d.start(language="de_DE.UTF-8")
    d.text("Richtung unbekannt")
    d.text("in einer liegenden Acht")


def main():
    if sys.argv[1] == "--list":
        print("\n".join(TESTS))
        return 0
    name = sys.argv[1]
    begin = time.time()
    desktop = Desktop()
    try:
        TESTS[name](desktop)
        desktop.quit()
        problems = [l for l in desktop.output().splitlines() if "CRITICAL" in l or "JS ERROR" in l or "TypeError" in l]
        assert not problems, "\n".join(problems[:5])
    except Exception:
        print(f"FAIL {name}\n{traceback.format_exc()}--- the app said:")
        print("\n".join(l for l in desktop.output().splitlines() if not l.startswith("trace"))[-1500:])
        return 1
    finally:
        try:
            desktop.close()
        except AssertionError as error:
            print(f"{name}: {error}")
    print(f"ok   {name} ({time.time() - begin:.0f} s)")
    return 0


sys.exit(main())
