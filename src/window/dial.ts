/**
 * The compass rose. It is painted once into a texture, and turning it only turns that texture: no text layout and no
 * paths while it moves. It draws only when it turns, and not at all while the reading stays within DEAD_BAND.
 */
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import GObject from 'gi://GObject?version=2.0';
import Graphene from 'gi://Graphene?version=1.0';
import Gsk from 'gi://Gsk?version=4.0';
import Gtk from 'gi://Gtk?version=4.0';
import Pango from 'gi://Pango?version=1.0';

import { ease, normalize, turn } from '../core/angles.ts';
import { shortPoint } from '../core/words.ts';

/** The sensor's noise: less than this does not move the dial. */
const DEAD_BAND = 0.3;
/** Once round the figure of eight. */
const EIGHT_MS = 4000;
const NATURAL = 320;
const MINIMUM = 180;

const rgba = (text: string, alpha = 1): Gdk.RGBA => {
  const color = new Gdk.RGBA();
  color.parse(text);
  color.alpha = alpha;
  return color;
};
const faded = (color: Gdk.RGBA, alpha: number): Gdk.RGBA => {
  const copy = color.copy();
  copy.alpha *= alpha;
  return copy;
};
const point = (x: number, y: number) => new Graphene.Point({ x, y });
const rect = (x: number, y: number, width: number, height: number) =>
  new Graphene.Rect({ origin: point(x, y), size: new Graphene.Size({ width, height }) });

function polygon(...corners: [number, number][]): Gsk.Path {
  const builder = Gsk.PathBuilder.new();
  corners.forEach(([x, y], i) => (i === 0 ? builder.move_to(x, y) : builder.line_to(x, y)));
  builder.close();
  return builder.to_path();
}

const EIGHT_REST = 0.16;

export class Dial extends Gtk.Widget {
  static {
    GObject.registerClass({ GTypeName: 'CompassDial', CssName: 'compass-dial' }, Dial);
  }

  /** For the tests: how often it was drawn. */
  drawn = 0;

  #heading: number | null = null;
  #shown = 0;
  #mark: number | null = null;
  #tick = 0;
  #last = 0;
  #eight = false;
  #eightTick = 0;
  /** Where on the eight the phone is, 0 to 1. At rest it is where it covers neither the crossing nor the arrow. */
  #eightAt = EIGHT_REST;
  #rose: { key: string; texture: Gdk.Texture } | null = null;
  readonly #style = Adw.StyleManager.get_default();

  constructor() {
    super({ accessibleRole: Gtk.AccessibleRole.IMG, focusable: true, hexpand: true, vexpand: true });
    const repaint = () => this.queue_draw();
    for (const property of ['dark', 'high-contrast', 'accent-color']) {
      const id = this.#style.connect(`notify::${property}`, repaint);
      this.connect('destroy', () => this.#style.disconnect(id));
    }
  }

  /** The direction at the top of the screen, or null while there is none. */
  setHeading(heading: number | null): void {
    const first = this.#heading === null || heading === null;
    if (!first && Math.abs(turn(this.#heading!, heading!)) < DEAD_BAND) return;
    this.#heading = heading;
    if (heading === null || first || !this.#animated()) {
      this.#stop();
      // without a heading it does not stay at the last one
      this.#shown = heading ?? 0;
      this.queue_draw();
    } else if (!this.#tick) {
      this.#last = 0;
      this.#tick = this.add_tick_callback((_widget, clock) => this.#step(clock.get_frame_time() / 1000));
    }
  }

  /** A direction to mark on the rose, or null. */
  setMark(mark: number | null): void {
    if (mark === this.#mark) return;
    this.#mark = mark;
    this.queue_draw();
  }

  /** Show, over a faint rose, how to move the phone. */
  setEight(on: boolean): void {
    if (on === this.#eight) return;
    this.#eight = on;
    this.#runEight();
    this.queue_draw();
  }

  #runEight(): void {
    if (this.#eightTick) this.remove_tick_callback(this.#eightTick);
    this.#eightTick = 0;
    this.#eightAt = EIGHT_REST;
    if (!this.#eight || !this.get_mapped() || !this.#animated()) return;
    let start = 0;
    this.#eightTick = this.add_tick_callback((_widget, clock) => {
      const time = clock.get_frame_time() / 1000;
      start ||= time;
      this.#eightAt = (EIGHT_REST + (time - start) / EIGHT_MS) % 1;
      this.queue_draw();
      return true;
    });
  }

  #animated(): boolean {
    const settings = this.get_settings() as Gtk.Settings & { gtkInterfaceReducedMotion?: number };
    // the second one is newer than GTK 4.20; 1 is REDUCE
    return settings.gtkEnableAnimations && settings.gtkInterfaceReducedMotion !== 1;
  }

  #step(time: number): boolean {
    const elapsed = this.#last ? time - this.#last : 16;
    this.#last = time;
    const next = ease(this.#shown, this.#heading!, elapsed);
    this.#shown = next ?? this.#heading!;
    this.queue_draw();
    if (next !== null) return true;
    this.#tick = 0;
    return false;
  }

  #stop(): void {
    if (this.#tick) this.remove_tick_callback(this.#tick);
    this.#tick = 0;
  }

  override vfunc_map(): void {
    super.vfunc_map();
    this.#runEight();
  }

  override vfunc_unmap(): void {
    // the clock of a hidden window stands still: go on from the newest reading when it comes back
    this.#stop();
    if (this.#heading !== null) this.#shown = this.#heading;
    super.vfunc_unmap();
    this.#runEight();
  }

  override vfunc_get_request_mode(): Gtk.SizeRequestMode {
    return Gtk.SizeRequestMode.CONSTANT_SIZE;
  }

  override vfunc_measure(): [number, number, number, number] {
    return [MINIMUM, NATURAL, -1, -1];
  }

  override vfunc_css_changed(change: Gtk.CssStyleChange): void {
    super.vfunc_css_changed(change);
    this.#rose = null;
  }

  override vfunc_snapshot(snapshot: Gtk.Snapshot): void {
    this.drawn++;
    const width = this.get_width();
    const height = this.get_height();
    const size = Math.min(width, height);
    const radius = size / 2 - 14;
    if (radius < 20) return;

    const dark = this.#style.dark;
    const contrast = this.#style.highContrast;
    const accent = Adw.accent_color_to_standalone_rgba(this.#style.accentColor, dark);

    snapshot.save();
    snapshot.translate(point(width / 2, height / 2));

    snapshot.save();
    snapshot.rotate(-this.#shown);
    const rose = this.#texture(radius, dark, contrast);
    if (this.#heading === null) snapshot.push_opacity(this.#eight ? 0.12 : contrast ? 0.6 : 0.35);
    if (rose)
      snapshot.append_scaled_texture(
        rose,
        Gsk.ScalingFilter.LINEAR,
        rect(-radius, -radius, 2 * radius, 2 * radius),
      );
    if (this.#heading === null) snapshot.pop();
    if (this.#mark !== null) {
      snapshot.rotate(this.#mark);
      const dot = Gsk.PathBuilder.new();
      dot.add_circle(point(0, -radius + 7), 7);
      snapshot.append_fill(dot.to_path(), Gsk.FillRule.WINDING, accent);
      snapshot.append_stroke(dot.to_path(), new Gsk.Stroke(2), dark ? rgba('#1e1e1e') : rgba('#ffffff'));
    }
    snapshot.restore();

    if (this.#eight) this.#paintEight(snapshot, radius, accent, dark, contrast);
    // the pointer stands still: this is where the top of the screen points
    else if (this.#heading !== null) {
      const tip = -radius + 3;
      snapshot.append_fill(
        polygon([0, tip], [-10, tip - 15], [10, tip - 15]),
        Gsk.FillRule.WINDING,
        this.get_color(),
      );
    }
    snapshot.restore();
  }

  /** A lying figure of eight, the way along it, and a phone on it that turns as it goes. */
  #paintEight(snapshot: Gtk.Snapshot, r: number, accent: Gdk.RGBA, dark: boolean, contrast: boolean): void {
    const at = (t: number): [number, number] => [
      r * 0.66 * Math.sin(2 * Math.PI * t),
      -r * 0.3 * Math.sin(4 * Math.PI * t),
    ];
    const builder = Gsk.PathBuilder.new();
    builder.move_to(...at(0));
    for (let i = 1; i < 96; i++) builder.line_to(...at(i / 96));
    builder.close();
    const line = new Gsk.Stroke(r * 0.03);
    const color = this.get_color();
    // together, so that the arrow does not show through the line
    snapshot.push_opacity(contrast ? 0.8 : 0.45);
    snapshot.append_stroke(builder.to_path(), line, color);

    // the arrow, on the other loop
    const [x, y] = at(0.57);
    const [toX, toY] = at(0.58);
    snapshot.save();
    snapshot.translate(point(x, y));
    snapshot.rotate((Math.atan2(toY - y, toX - x) * 180) / Math.PI);
    const tip = r * 0.07;
    snapshot.append_fill(polygon([tip, 0], [-tip, -tip], [-tip, tip]), Gsk.FillRule.WINDING, color);
    snapshot.restore();
    snapshot.pop();

    snapshot.save();
    snapshot.translate(point(...at(this.#eightAt)));
    snapshot.rotate(35 * Math.sin(2 * Math.PI * this.#eightAt));
    const phone = (width: number, height: number, corner: number, fill: Gdk.RGBA) => {
      const box = new Gsk.RoundedRect();
      box.init_from_rect(rect(-width / 2, -height / 2, width, height), corner);
      const path = Gsk.PathBuilder.new();
      path.add_rounded_rect(box);
      snapshot.append_fill(path.to_path(), Gsk.FillRule.WINDING, fill);
    };
    phone(r * 0.24, r * 0.42, r * 0.045, accent);
    phone(r * 0.18, r * 0.34, r * 0.02, rgba(dark ? '#1e1e1e' : '#ffffff'));
    snapshot.restore();
  }

  #texture(radius: number, dark: boolean, contrast: boolean): Gdk.Texture | null {
    const native = this.get_native();
    const renderer = native?.get_renderer();
    const scale = native?.get_surface()?.get_scale() ?? 1;
    if (!renderer) return null;
    const color = this.get_color();
    const key = [radius, scale, dark, contrast, color.to_string()].join();
    if (this.#rose?.key === key) return this.#rose.texture;

    const snapshot = Gtk.Snapshot.new();
    snapshot.scale(scale, scale);
    snapshot.translate(point(radius, radius));
    this.#paint(snapshot, radius, color, dark, contrast);
    const node = snapshot.to_node();
    if (!node) return null;
    const pixels = Math.ceil(2 * radius * scale);
    const texture = renderer.render_texture(node, rect(0, 0, pixels, pixels));
    this.#rose = { key, texture };
    return texture;
  }

  #paint(snapshot: Gtk.Snapshot, r: number, color: Gdk.RGBA, dark: boolean, contrast: boolean): void {
    const strong = contrast ? 1 : 0.85;
    const weak = contrast ? 0.9 : 0.4;
    const north = contrast ? rgba(dark ? '#ff938c' : '#a51d2d') : rgba(dark ? '#ff7b63' : '#e01b24');

    // the ring of ticks
    for (let angle = 0; angle < 360; angle += 5) {
      const main = angle % 30 === 0;
      snapshot.save();
      snapshot.rotate(angle);
      const width = main ? 3 : contrast ? 2 : 1.5;
      snapshot.append_color(
        angle === 0 ? north : faded(color, main ? strong : weak),
        rect(-width / 2, -r + 4, width, main ? r * 0.1 : r * 0.06),
      );
      snapshot.restore();
    }

    // the numbers and the points, upright when their direction is at the top
    for (let angle = 0; angle < 360; angle += 30) {
      if (angle % 90 !== 0) {
        this.#write(
          snapshot,
          String(angle),
          angle,
          r * 0.8,
          r * 0.088,
          false,
          faded(color, contrast ? 1 : 0.75),
        );
      }
    }
    for (let angle = 0; angle < 360; angle += 90) {
      this.#write(snapshot, shortPoint(angle), angle, r * 0.76, r * 0.18, true, angle === 0 ? north : color);
    }

    // the star: eight points, each with a light and a dark side
    const spike = (angle: number, length: number, waist: number, light: Gdk.RGBA, shade: Gdk.RGBA) => {
      snapshot.save();
      snapshot.rotate(angle);
      snapshot.append_fill(polygon([0, 0], [-waist, -waist], [0, -length]), Gsk.FillRule.WINDING, light);
      snapshot.append_fill(polygon([0, 0], [waist, -waist], [0, -length]), Gsk.FillRule.WINDING, shade);
      snapshot.restore();
    };
    for (const angle of [45, 135, 225, 315]) {
      spike(
        angle,
        r * 0.36,
        r * 0.07,
        faded(color, contrast ? 0.35 : 0.15),
        faded(color, contrast ? 0.7 : 0.3),
      );
    }
    for (const angle of [90, 180, 270]) {
      spike(angle, r * 0.58, r * 0.085, faded(color, contrast ? 0.6 : 0.4), faded(color, contrast ? 1 : 0.7));
    }
    spike(0, r * 0.58, r * 0.085, faded(north, contrast ? 0.8 : 0.7), north);
  }

  /** Text centred at a distance from the middle, along a direction. */
  #write(
    snapshot: Gtk.Snapshot,
    text: string,
    angle: number,
    distance: number,
    size: number,
    bold: boolean,
    color: Gdk.RGBA,
  ): void {
    const layout = this.create_pango_layout(text);
    const font = layout.get_context().get_font_description()?.copy() ?? new Pango.FontDescription();
    font.set_absolute_size(size * Pango.SCALE);
    font.set_weight(bold ? Pango.Weight.BOLD : Pango.Weight.MEDIUM);
    layout.set_font_description(font);
    const [ink] = layout.get_pixel_extents();
    if (!ink) return;
    snapshot.save();
    snapshot.rotate(angle);
    snapshot.translate(point(-ink.x - ink.width / 2, -distance - ink.y - ink.height / 2));
    snapshot.append_layout(layout, color);
    snapshot.restore();
  }

  /** For the tests: where the rose stands now. */
  get shown(): number {
    return normalize(this.#shown);
  }
}
