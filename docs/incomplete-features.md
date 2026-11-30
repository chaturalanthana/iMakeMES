# Incomplete after this pass

These are not done. Screens that are not listed here are wired to the API and covered by the acceptance tests or by the Kotlin unit tests.

- iOS client.
- Printer drivers. The studio stores QR label text. It does not spool ZPL to a printer.
- Finite-capacity scheduling. Simulation checks the flow graph and quantities. It does not schedule labour or tools.
- Dashboards beyond the machine board, ledger, and shift summary.
- SQLCipher encryption of the on-device database.
- Translations. The UI is English.
- Android instrumentation on a device. `mobile/app` contains the Compose operator UI, Room outbox, and CameraX scanner. This environment had no Android SDK, so only `:core:test` (rules and outbox) was executed. Assemble the app with Android Studio or `ANDROID_HOME` set.
- Full projection replay. Balances are updated with each ledger insert. The rebuild command reports totals and does not yet reconstruct balances from scratch.
- Playwright browser install was not required for the API acceptance suite. Run `pnpm --filter @imake/web test:e2e` after installing browsers.

The acceptance suite covers ERP, CSV, and manual work orders, batch release, machine exclusivity, acceptance-mode partial transfer, split, serialization, QC hold and release, offline sync, duplicate events, a stale lease, and ledger immutability.
