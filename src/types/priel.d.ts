// gjsify's `&optional` form: the namespace, or `undefined` where libpriel is not installed.
declare module 'gi://Priel?version=0&optional' {
  import type Adw from 'gi://Adw?version=1';
  const Priel: { MenuSheet?: new (properties: Record<string, unknown>) => Adw.Dialog } | undefined;
  export default Priel;
}
