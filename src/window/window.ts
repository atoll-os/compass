/** The window: puts the sensor, the screen's turn and the position together and shows them. */
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio?version=2.0';
import GLib from 'gi://GLib?version=2.0';
import Gtk from 'gi://Gtk?version=4.0';

import { normalize, steadyDegrees } from '../core/angles.ts';
import { Announcer } from '../core/announcer.ts';
import { decimalYear, magneticField, modelCovers } from '../core/declination.ts';
import { _, fmt } from '../core/i18n.ts';
import { APP_ID } from '../core/identity.ts';
import { altitudeText, positionText, roundingText } from '../core/position.ts';
import { screenHeading } from '../core/screen.ts';
import { Steadiness } from '../core/steadiness.ts';
import { type Trust, TrustFilter } from '../core/trust.ts';
import { declinationText, shortPoint, spokenHeading, wayToMark } from '../core/words.ts';
import { DisplayTurn } from '../services/display.ts';
import { CITY, EXACT, Location } from '../services/location.ts';
import { CompassSensor, now, type SensorState } from '../services/sensor.ts';
import { Settings } from '../services/settings.ts';
import { calibrationDialog } from './calibration.ts';
import { Dial } from './dial.ts';
import { newMenuSheet } from './priel.ts';
import { testHooks } from './test-hooks.ts';

/** After this long without a first reading the window says what may help. */
const PATIENCE_S = 8;
/** Wider than high: the dial on the left, the rest on the right. */
const SIDEWAYS = 'min-aspect-ratio: 5/4';
const WIDE = 'min-width: 550sp';

/** What the window says instead of a compass. */
function trouble(state: SensorState): { title: string; text: string; icon: string } | null {
  const icon = `${APP_ID}-symbolic`;
  switch (state) {
    case 'no-service':
      return {
        icon,
        title: _('No Sensor Service'),
        text: _(
          'The compass is read through iio-sensor-proxy, which is not running. It also ends by itself on a device without sensors.',
        ),
      };
    case 'no-sensor':
      return {
        icon,
        title: _('No Compass Sensor'),
        text: _('This device has no compass, or it is not supported yet.'),
      };
    case 'denied':
      return {
        icon: 'changes-prevent-symbolic',
        title: _('No Access to the Compass'),
        text: _('The system only lets the person at the device read its sensors.'),
      };
    case 'failed':
      return {
        icon: 'dialog-error-symbolic',
        title: _('The Compass Cannot Be Read'),
        text: _('The sensor service answered with an error.'),
      };
    default:
      return null;
  }
}

export function createWindow(app: Adw.Application): Adw.ApplicationWindow {
  const window = new Adw.ApplicationWindow({
    application: app,
    title: _('Compass'),
    defaultWidth: 400,
    defaultHeight: 720,
    widthRequest: 320,
    heightRequest: 280,
  });
  const settings = new Settings(APP_ID);

  // ── the dial and what it says ─────────────────────────────────────────────

  const dial = new Dial();
  const degrees = new Gtk.Label({ cssClasses: ['compass-degrees'] });
  const compassPoint = new Gtk.Label({ cssClasses: ['compass-point'], valign: Gtk.Align.CENTER });
  // the dial has the whole sentence for a screen reader; these would say it again
  const readout = new Gtk.Box({
    halign: Gtk.Align.CENTER,
    spacing: 12,
    accessibleRole: Gtk.AccessibleRole.PRESENTATION,
  });
  readout.append(degrees);
  readout.append(compassPoint);
  const unknown = new Gtk.Label({
    label: _('Direction Unknown'),
    wrap: true,
    justify: Gtk.Justification.CENTER,
    visible: false,
    cssClasses: ['title-2', 'compass-unknown'],
  });
  const caption = new Gtk.Label({
    wrap: true,
    justify: Gtk.Justification.CENTER,
    cssClasses: ['dimmed'],
  });

  const hintLabel = new Gtk.Label({ wrap: true, xalign: 0, hexpand: true });
  const hintButton = new Gtk.Button({
    label: _('How'),
    valign: Gtk.Align.CENTER,
    actionName: 'win.calibrate',
    cssClasses: ['compass-touch'],
  });
  const hintBox = new Gtk.Box({
    spacing: 12,
    accessibleRole: Gtk.AccessibleRole.STATUS,
    cssClasses: ['card'],
  });
  const hintContent = new Gtk.Box({
    spacing: 12,
    marginTop: 6,
    marginBottom: 6,
    marginStart: 12,
    marginEnd: 12,
  });
  hintContent.append(hintLabel);
  hintContent.append(hintButton);
  hintBox.append(hintContent);
  const hint = new Gtk.Revealer({ child: hintBox, visible: false });

  // ── which north, the mark, the position ───────────────────────────────────

  const norths = new Adw.ToggleGroup({ homogeneous: true, cssClasses: ['compass-touch'] });
  norths.add(new Adw.Toggle({ name: 'magnetic', label: _('Magnetic'), tooltip: _('Magnetic north') }));
  norths.add(new Adw.Toggle({ name: 'true', label: _('True'), tooltip: _('True north') }));
  norths.update_property([Gtk.AccessibleProperty.LABEL], [_('North reference')]);

  const markButton = new Gtk.Button({
    actionName: 'win.mark',
    cssClasses: ['pill', 'compass-touch'],
    halign: Gtk.Align.CENTER,
  });
  const markLabel = new Gtk.Label({ wrap: true, justify: Gtk.Justification.CENTER, visible: false });

  const positionButton = new Gtk.Button({
    label: _('Show Position'),
    halign: Gtk.Align.CENTER,
    cssClasses: ['pill', 'compass-touch'],
  });
  const place = new Adw.ActionRow({
    title: _('Position'),
    cssClasses: ['property'],
    subtitleSelectable: true,
  });
  const altitude = new Adw.ActionRow({ title: _('Altitude'), cssClasses: ['property'] });
  const hide = new Gtk.Button({
    iconName: 'window-close-symbolic',
    tooltipText: _('Hide Position'),
    valign: Gtk.Align.CENTER,
    widthRequest: 44,
    heightRequest: 44,
    cssClasses: ['flat', 'circular'],
  });
  place.add_suffix(hide);
  const placeList = new Gtk.ListBox({ selectionMode: Gtk.SelectionMode.NONE, cssClasses: ['boxed-list'] });
  placeList.append(place);
  placeList.append(altitude);
  const placeNote = new Gtk.Label({ wrap: true, xalign: 0, cssClasses: ['caption', 'dimmed'] });
  const placeBox = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6, visible: false });
  placeBox.append(placeList);
  placeBox.append(placeNote);

  const details = new Gtk.Box({
    orientation: Gtk.Orientation.VERTICAL,
    spacing: 12,
    valign: Gtk.Align.CENTER,
    marginBottom: 18,
  });
  const said = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
  said.append(readout);
  said.append(unknown);
  said.append(caption);
  for (const child of [said, hint, norths, markLabel, markButton, positionButton, placeBox])
    details.append(child);

  const page = new Gtk.Box({
    orientation: Gtk.Orientation.VERTICAL,
    spacing: 12,
    marginStart: 12,
    marginEnd: 12,
    marginTop: 6,
  });
  page.append(dial);
  // upright all of it scrolls as one; sideways the dial stays and only this does
  const beside = new Gtk.ScrolledWindow({
    hscrollbarPolicy: Gtk.PolicyType.NEVER,
    vscrollbarPolicy: Gtk.PolicyType.NEVER,
    child: new Adw.Clamp({ maximumSize: 420, child: details }),
  });
  page.append(beside);
  const scroller = new Gtk.ScrolledWindow({ hscrollbarPolicy: Gtk.PolicyType.NEVER, child: page });

  // ── the bars ──────────────────────────────────────────────────────────────

  const status = new Adw.StatusPage();
  const pages = new Gtk.Stack({ vexpand: true, hhomogeneous: false, vhomogeneous: false });
  pages.add_named(scroller, 'compass');
  pages.add_named(status, 'status');

  const menu = new Gio.Menu();
  menu.append(_('Calibrate Compass'), 'win.calibrate');
  menu.append(_('About Compass'), 'app.about');
  const menuTitle = _('Main Menu');
  const popoverButton = new Gtk.MenuButton({
    iconName: 'open-menu-symbolic',
    tooltipText: menuTitle,
    menuModel: menu,
    primary: true,
  });
  const sheetButton = new Gtk.Button({
    iconName: 'open-menu-symbolic',
    tooltipText: menuTitle,
    visible: false,
  });
  sheetButton.connect('clicked', () => newMenuSheet?.(menu, menuTitle).present(window));
  const header = new Adw.HeaderBar();
  header.pack_end(popoverButton);
  header.pack_end(sheetButton);
  const view = new Adw.ToolbarView({ content: pages });
  view.add_top_bar(header);
  // `priel-touch` belongs on a widget around the header bar, from the start
  const content = new Adw.Bin({ child: view, cssClasses: ['priel-touch'] });
  window.content = content;

  let wide = false;
  let sideways = false;
  const arrange = () => {
    const sheet = !wide && newMenuSheet !== null;
    sheetButton.visible = sheet;
    popoverButton.visible = !sheet;
    if (wide) content.remove_css_class('priel-touch');
    else content.add_css_class('priel-touch');
    page.orientation = sideways ? Gtk.Orientation.HORIZONTAL : Gtk.Orientation.VERTICAL;
    page.homogeneous = sideways;
    scroller.vscrollbarPolicy = sideways ? Gtk.PolicyType.NEVER : Gtk.PolicyType.AUTOMATIC;
    beside.vscrollbarPolicy = sideways ? Gtk.PolicyType.AUTOMATIC : Gtk.PolicyType.NEVER;
  };
  // a window uses one breakpoint at a time, the last that fits: so each says all of it
  const breakpoint = (condition: string, isWide: boolean, isSideways: boolean) => {
    const b = Adw.Breakpoint.new(Adw.BreakpointCondition.parse(condition));
    b.connect('apply', () => {
      wide = isWide;
      sideways = isSideways;
      arrange();
    });
    b.connect('unapply', () => {
      wide = false;
      sideways = false;
      arrange();
    });
    window.add_breakpoint(b);
  };
  breakpoint(WIDE, true, false);
  breakpoint(SIDEWAYS, false, true);
  breakpoint(`${WIDE} and ${SIDEWAYS}`, true, true);
  arrange();

  // ── what is known, and how it is shown ────────────────────────────────────

  let device: number | null = null;
  let visible = false;
  let wantTrue = settings.trueNorth;
  let wantPlace = false;
  let shownDegrees: number | null = null;
  /** By magnetic north, so that it stays where it is when the other north is chosen. */
  let mark: number | null = null;
  let late = false;
  /** Why true north could not be had, until the person chooses again. */
  let refused: string | null = null;
  let patience = 0;
  let again = 0;
  let steadyTimer = 0;
  const steadiness = new Steadiness();
  let announcer = new Announcer();
  /** What the sensor thinks of its heading, and what the window goes by. */
  const trust = new TrustFilter();
  let trusted: Trust = 'unknown';
  let trustTimer = 0;

  const field = () => {
    const fix = location.fix;
    if (!wantTrue || !fix) return null;
    return magneticField(fix.latitude, fix.longitude, decimalYear(new Date()), (fix.altitude ?? 0) / 1000);
  };
  /** What to add to a magnetic direction; 0 while true north is not known. */
  let offset = 0;

  /** Null also while the sensor says that its heading is worth nothing. */
  const magnetic = () =>
    device === null || trusted === 'none' ? null : screenHeading(device, display.turned);

  const showHeading = () => {
    const at = magnetic();
    if (at === null) {
      shownDegrees = null;
      dial.setHeading(null);
      dial.setMark(null);
      degrees.label = '–';
      compassPoint.label = '';
      dial.update_property(
        [Gtk.AccessibleProperty.LABEL],
        [
          trusted === 'none'
            ? _('Direction unknown, the compass needs to be calibrated')
            : _('Compass, waiting for the sensor'),
        ],
      );
      if (again) GLib.source_remove(again);
      again = 0;
      markAction.enabled = false;
      return;
    }
    const heading = normalize(at + offset);
    dial.setHeading(heading);
    dial.setMark(mark === null ? null : normalize(mark + offset));
    const whole = steadyDegrees(shownDegrees, heading);
    if (whole !== shownDegrees) {
      shownDegrees = whole;
      degrees.label = `${whole}°`;
      compassPoint.label = shortPoint(whole);
      dial.update_property([Gtk.AccessibleProperty.LABEL], [spokenHeading(whole)]);
    }
    markAction.enabled = true;
    if (mark !== null) {
      const way = wayToMark(at, mark);
      const text = fmt(_('Marked {degrees}°: {way}'), {
        degrees: Math.round(normalize(mark + offset)) % 360,
        way,
      });
      if (markLabel.label !== text) markLabel.label = text;
    }
    announce(heading);
  };

  const announce = (heading: number) => {
    if (again) GLib.source_remove(again);
    again = 0;
    const next = announcer.next(now(), heading);
    // the window's: a widget that no reader has looked at yet has no voice
    if (next.say) window.announce(spokenHeading(heading), Gtk.AccessibleAnnouncementPriority.LOW);
    else if (next.again !== null) {
      again = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.ceil(next.again), () => {
        again = 0;
        const at = magnetic();
        if (visible && at !== null) announce(normalize(at + offset));
        return GLib.SOURCE_REMOVE;
      });
    }
  };

  /** Everything that does not change with every reading. */
  const showRest = () => {
    const problem = trouble(sensor.state);
    if (problem) {
      status.iconName = problem.icon;
      status.title = problem.title;
      status.description = problem.text;
    }
    pages.visibleChildName = problem ? 'status' : 'compass';

    const here = field();
    offset = here?.usable ? here.declination : 0;
    norths.activeName = wantTrue ? 'true' : 'magnetic';
    const lost = trusted === 'none';
    readout.visible = !lost;
    unknown.visible = lost;
    dial.setEight(lost);
    if (lost) caption.label = eightText();
    else if (sensor.state === 'waiting') caption.label = _('Waiting for the first reading…');
    else if (here?.usable) {
      caption.label = [
        fmt(_('True north, magnetic north is {declination}'), {
          declination: declinationText(here.declination).replace(' ', '\u00a0'),
        }),
        ...(modelCovers(new Date())
          ? []
          : [_('The magnetic model is out of date; an update of Compass brings a new one.')]),
      ].join('\n');
    } else if (here)
      caption.label = _('Magnetic north. So close to a magnetic pole, true north cannot be told.');
    else if (wantTrue) caption.label = _('Magnetic north, until your position is known');
    else caption.label = _('Magnetic north');

    // a sensor that judges itself knows better than the look at its readings
    const unsteady = sensor.state === 'reading' && trusted === 'unknown' && steadiness.unsteady(now());
    const rough = trusted === 'low';
    const waiting = sensor.state === 'waiting' && late;
    if (rough) hintLabel.label = roughText();
    else if (unsteady) hintLabel.label = _('The needle jumps. The compass needs to be calibrated.');
    else if (waiting) hintLabel.label = _('No reading yet. Moving the device can wake the sensor.');
    else if (refused) hintLabel.label = refused;
    hintButton.visible = rough || unsteady || waiting;
    hint.visible = rough || unsteady || waiting || refused !== null;
    hint.revealChild = hint.visible;

    markButton.label = mark === null ? _('Mark Direction') : _('Clear Mark');
    markLabel.visible = mark !== null && magnetic() !== null;

    positionButton.visible = !wantPlace;
    placeBox.visible = wantPlace;
    const found = location.state === 'found' && location.fix;
    altitude.visible = Boolean(found);
    if (found) {
      place.subtitle = positionText(found);
      altitude.subtitle = altitudeText(found.altitude);
      placeNote.label = roundingText(found);
    } else {
      place.subtitle = locationProblem() ?? _('Searching…');
      placeNote.label = '';
    }
    placeNote.visible = Boolean(found);
    showHeading();
  };

  const locationProblem = (): string | null => {
    switch (location.state) {
      case 'denied':
        return _('Location access is off. You can allow it in Settings, under Privacy.');
      case 'missing':
        return _('The location service is not installed.');
      case 'failed':
        return _('The position cannot be found right now.');
      default:
        return null;
    }
  };

  const locationChanged = () => {
    const problem = locationProblem();
    if (problem && wantTrue && !location.fix) {
      // back to the north that can be shown; the choice stays saved for when there is a position again
      wantTrue = false;
      refused = problem;
    }
    askLocation();
    showRest();
  };

  /** The position runs only for what is on the screen, and for true north one fix is enough. */
  const askLocation = () => {
    if (visible && wantPlace) location.want(EXACT);
    else if (visible && wantTrue && !location.fix) location.want(CITY);
    else location.want(0);
  };

  const location = new Location(APP_ID, locationChanged);
  const display = new DisplayTurn(app.get_dbus_connection(), () => {
    // the phone was turned, not the person: the needle did not jump
    steadiness.reset();
    showHeading();
  });

  const waitForReading = (on: boolean) => {
    if (patience) GLib.source_remove(patience);
    patience = 0;
    late = false;
    if (!on) return;
    patience = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, PATIENCE_S, () => {
      patience = 0;
      late = true;
      showRest();
      return GLib.SOURCE_REMOVE;
    });
  };

  const eightText = () =>
    _(
      'Move the device through the air in a lying figure of eight, a few times, until the direction appears. Stay away from metal and magnets.',
    );
  const roughText = () => _('The direction is imprecise. Moving the device in a figure of eight helps.');

  /** Go by the sensor's judgement once it has held; true when that changed what the window shows. */
  const judge = (): boolean => {
    if (trustTimer) GLib.source_remove(trustTimer);
    trustTimer = 0;
    const wait = trust.update(now());
    if (wait !== null) {
      trustTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.ceil(wait), () => {
        trustTimer = 0;
        if (judge()) showRest();
        return GLib.SOURCE_REMOVE;
      });
    }
    if (trust.level === trusted) return false;
    // the direction is news again after it was unknown
    if (trusted === 'none') announcer = new Announcer();
    trusted = trust.level;
    if (trusted === 'none')
      window.announce(`${unknown.label}. ${eightText()}`, Gtk.AccessibleAnnouncementPriority.MEDIUM);
    else if (trusted === 'low') window.announce(roughText(), Gtk.AccessibleAnnouncementPriority.MEDIUM);
    return true;
  };

  const sensor = new CompassSensor(
    (state) => {
      if (state !== 'reading') {
        device = null;
        trust.reset();
        judge();
      }
      waitForReading(state === 'waiting' && visible);
      showRest();
    },
    (heading) => {
      device = heading;
      const before = steadiness.unsteady(now());
      steadiness.push(now(), heading);
      if (!before && steadiness.unsteady(now())) {
        showRest();
        watchSteadiness();
      } else showHeading();
    },
    (accuracy) => {
      trust.push(now(), accuracy);
      if (judge()) showRest();
    },
  );

  /** Take the hint away again, also when no reading comes any more. */
  const watchSteadiness = () => {
    if (steadyTimer) return;
    steadyTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
      if (steadiness.unsteady(now())) return GLib.SOURCE_CONTINUE;
      steadyTimer = 0;
      showRest();
      return GLib.SOURCE_REMOVE;
    });
  };

  // ── what the person does ──────────────────────────────────────────────────

  const action = (name: string, run: () => void, accels: string[] = []) => {
    const a = new Gio.SimpleAction({ name });
    a.connect('activate', run);
    window.add_action(a);
    if (accels.length > 0) app.set_accels_for_action(`win.${name}`, accels);
    return a;
  };
  action('close', () => window.close(), ['<Control>w', '<Control>q']);
  action('calibrate', () => calibrationDialog().present(window), ['F1']);
  const markAction = action(
    'mark',
    () => {
      const at = magnetic();
      if (at === null) return;
      mark = mark === null ? at : null;
      showRest();
      const text =
        mark === null
          ? _('Mark cleared')
          : fmt(_('Marked: {heading}'), { heading: spokenHeading(normalize(mark + offset)) });
      window.announce(text, Gtk.AccessibleAnnouncementPriority.MEDIUM);
    },
    ['<Control>d'],
  );
  const tap = new Gtk.GestureClick();
  tap.connect('released', () => window.activate_action('win.mark', null));
  dial.add_controller(tap);
  const keys = new Gtk.ShortcutController();
  for (const trigger of ['space', 'Return', 'KP_Enter']) {
    keys.add_shortcut(
      new Gtk.Shortcut({
        trigger: Gtk.ShortcutTrigger.parse_string(trigger),
        action: Gtk.NamedAction.new('win.mark'),
      }),
    );
  }
  dial.add_controller(keys);

  norths.connect('notify::active-name', () => {
    const chosen = norths.activeName === 'true';
    if (chosen === wantTrue) return;
    wantTrue = chosen;
    settings.trueNorth = chosen;
    refused = null;
    if (chosen && locationProblem()) location.retry();
    askLocation();
    showRest();
  });
  const showPlace = (on: boolean) => {
    wantPlace = on;
    if (on && locationProblem()) location.retry();
    askLocation();
    showRest();
    if (on) hide.grab_focus();
    else positionButton.grab_focus();
  };
  positionButton.connect('clicked', () => showPlace(true));
  hide.connect('clicked', () => showPlace(false));

  // ── seen or not ───────────────────────────────────────────────────────────

  const seen = () => {
    const is = window.get_mapped() && !window.suspended;
    if (is === visible) return;
    visible = is;
    if (is) void display.refresh();
    sensor.want(is);
    waitForReading(is && sensor.state === 'waiting');
    askLocation();
    if (!is) steadiness.reset();
  };
  window.connect('notify::suspended', seen);
  window.connect('map', seen);
  window.connect('unmap', seen);
  // not `close-request`: with a dialog open that closes only the dialog
  const stop = () => {
    for (const id of [patience, again, steadyTimer, trustTimer]) if (id) GLib.source_remove(id);
    patience = again = steadyTimer = trustTimer = 0;
    visible = false;
    location.want(0);
    sensor.close();
  };
  window.connect('destroy', stop);
  // with the last window the app ends, and that can come first
  app.connect('shutdown', stop);

  showRest();
  testHooks(window, dial);
  return window;
}
