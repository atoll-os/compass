/**
 * Priel, the library of touch widgets, where it is installed: the main menu as a sheet and 44 px buttons in the
 * header bar. It is optional; without it the menu is a popover. `COMPASS_PRIEL=0` turns it off to see that.
 */
import type Adw from 'gi://Adw?version=1';
import type Gio from 'gi://Gio?version=2.0';
import GLib from 'gi://GLib?version=2.0';
import Priel from 'gi://Priel?version=0&optional';

const namespace = GLib.getenv('COMPASS_PRIEL') === '0' ? undefined : Priel;

export const newMenuSheet: ((menu: Gio.MenuModel, title: string) => Adw.Dialog) | null = namespace?.MenuSheet
  ? (menuModel, title) => new namespace.MenuSheet!({ menuModel, title })
  : null;
