# Relative reply times

[简体中文](README.zh.md)

Shows how long ago each reply finished, such as “5 minutes ago”.
Point at it to see the actual time.

Run `pnpm install --frozen-lockfile` in the source checkout to build it.
In **Plugins** > **Add plugin**, choose this directory or use `install_bundle` for it.

- The time at the end of a finished reply counts up from “just now” through minutes,
  hours, days, weeks, months, and years.
  It counts calendar days once 24 hours have passed and the local date has changed.
  When clocks go back, you may see “24 hours ago” until midnight.
- Point at the time to see the one DSH prints, such as `14:25` or `12/21 14:25`.
  On a touch screen, tap to switch between the two.
- To always show the actual time, open **Plugins** > **Relative reply times**
  and turn off **Show relative time by default**.
  The choice is saved in the DSH profile.

The times next to your own messages and in the sidebar stay as DSH shows them.
Disable the plugin in **Plugins** to restore the native time.
With Atlas Profile installed, the same switch also appears under **Sessions** on its page in **Settings**.

[Project documentation](docs/README.md)
