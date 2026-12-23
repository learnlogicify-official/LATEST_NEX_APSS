# NexNav (`local_nexnav`)

Puts Nex apps in the **left sidebar** (Moodle flat navigation) and removes them from the **top custom menu**.

## Install

1. Copy to `{moodle}/local/nexnav`.
2. Site administration → Notifications → upgrade.
3. Leave **Enable sidebar navigation** on (default).

## Behaviour

- Draws a **fixed left sidebar** on every logged-in page (works with RemUI / Elements, which ignore Moodle flat-nav).
- When enabled, other Nex plugins skip `$CFG->custommenuitems` injection (`local_nexnav_owns_topmenu()`).
- Scrubs leftover top-menu rows pointing at Nex plugins, and hides any that still appear in the navbar via CSS/JS.
- Sidebar lists only **installed** apps the user can **view**.

## Disable

Site administration → Plugins → Local plugins → NexNav → uncheck Enable. Individual plugins can then use their own “Show in site navbar” settings again.
