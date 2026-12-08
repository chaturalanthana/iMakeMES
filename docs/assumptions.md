# Assumptions

- One organization per deployment, with many factories. There is no tenant header and no hardcoded machine cap. The design target is 150 to 400 machines.
- About 350 concurrent users: 280 mobile operators and 70 web users.
- Steady load is about 2 events per machine per minute, or 5 to 15 events per second at 150 to 400 machines. Shift start can drain offline backlogs at about 150 events per second for a short burst.
- A device may stay offline for 72 hours and hold about 10,000 events.
- The ledger grows by about 15 to 25 million rows a year. It is partitioned by month on `received_at`. Twenty-four months stay attached. Older partitions are detached to archive.
- Targets checked by the load harness: a 50-event sync push at p95 under 300 ms, sustained ingest of at least 200 events per second, the machine board at p95 under 150 ms, and a workstation bootstrap under 2 MB.
- Operator devices are Android 8 or newer (minSdk 26), often shared, with a camera for machine QR codes.
- MES creates production batches. ERP sends order demand and receives batch numbers, progress, consumption, output, QC, and scrap.
- Quantities are decimal strings. The base unit conversion is a single factor.
- Product families are a global registry; factories assign families they produce. Shopfloor artboards (workstation flows) are factory-scoped per assigned family, so the same family can have different flows in different factories.
- Workstation definitions (machines, forms, warehouses, QC, stickers) are factory-global. A family artboard places/assigns those workstations and owns only layout and links; editing a workstation updates it for every family board in that factory.
- One published configuration version is active per finished-goods product family. Jobs store that version id and do not follow later drafts.
