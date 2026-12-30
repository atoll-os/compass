/** The one setting: which north the person chose. Never a position. */
import GLib from 'gi://GLib?version=2.0';

const GROUP = 'compass';
const KEY = 'true-north';

export class Settings {
  readonly #path: string;

  constructor(appId: string) {
    this.#path = GLib.build_filenamev([GLib.get_user_config_dir(), appId, 'settings.ini']);
  }

  get trueNorth(): boolean {
    const file = new GLib.KeyFile();
    try {
      file.load_from_file(this.#path, GLib.KeyFileFlags.NONE);
      return file.get_boolean(GROUP, KEY);
    } catch {
      return false;
    }
  }

  set trueNorth(value: boolean) {
    const file = new GLib.KeyFile();
    file.set_boolean(GROUP, KEY, value);
    try {
      GLib.mkdir_with_parents(GLib.path_get_dirname(this.#path), 0o700);
      file.save_to_file(this.#path);
    } catch (error) {
      console.warn(`the setting is not saved: ${error}`);
    }
  }
}
