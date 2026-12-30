/** Imported first: binds the catalogue before any string is built. */
import Gettext from 'gettext';
import GLib from 'gi://GLib?version=2.0';

import { setTranslator } from '../core/i18n.ts';
import { TEXT_DOMAIN } from '../core/identity.ts';

/** `gjsify ship`'s launcher names the directory; in a build tree it is beside the bundle. */
function localeDir(): string {
  const named = GLib.getenv('GJSIFY_LOCALE_DIR');
  if (named) return named;
  const [bundle] = GLib.filename_from_uri(import.meta.url);
  const beside = GLib.build_filenamev([GLib.path_get_dirname(bundle), 'locale']);
  return GLib.file_test(beside, GLib.FileTest.IS_DIR) ? beside : '/usr/share/locale';
}

Gettext.setlocale(Gettext.LocaleCategory.ALL, '');
Gettext.bindtextdomain(TEXT_DOMAIN, localeDir());
Gettext.textdomain(TEXT_DOMAIN);
setTranslator((msgid) => Gettext.dgettext(TEXT_DOMAIN, msgid));
