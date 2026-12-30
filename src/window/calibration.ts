/** How to calibrate. The sensor does it by itself while it is moved; there is nothing to start. */
import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';

import { _ } from '../core/i18n.ts';

export function calibrationDialog(): Adw.Dialog {
  const steps = [
    _('Go away from metal, magnets, loudspeakers and cars. Take off a case with a magnet.'),
    _('Move the device through the air in a figure of eight, a few times, and turn it over as you do.'),
    _('Then hold it flat, with the screen up.'),
  ];
  const list = new Gtk.ListBox({ selectionMode: Gtk.SelectionMode.NONE, cssClasses: ['boxed-list'] });
  steps.forEach((step, i) => {
    const row = new Adw.ActionRow({ title: step, titleLines: 0 });
    row.add_prefix(new Gtk.Label({ label: String(i + 1), cssClasses: ['heading', 'accent'] }));
    list.append(row);
  });
  const box = new Gtk.Box({
    orientation: Gtk.Orientation.VERTICAL,
    spacing: 12,
    marginTop: 6,
    marginBottom: 24,
    marginStart: 12,
    marginEnd: 12,
  });
  box.append(list);
  box.append(
    new Gtk.Label({
      label: _('The sensor learns while it is moved, so there is nothing to start or stop.'),
      wrap: true,
      xalign: 0,
      cssClasses: ['caption', 'dimmed'],
    }),
  );
  const view = new Adw.ToolbarView({
    content: new Gtk.ScrolledWindow({
      hscrollbarPolicy: Gtk.PolicyType.NEVER,
      propagateNaturalHeight: true,
      child: box,
    }),
  });
  view.add_top_bar(new Adw.HeaderBar());
  return new Adw.Dialog({
    title: _('Calibrate Compass'),
    contentWidth: 420,
    child: new Adw.Bin({ child: view, cssClasses: ['priel-touch'] }),
  });
}
