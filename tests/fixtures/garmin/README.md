Fixtures for tests/garmin.test.mjs.

- `walk-fenix5.fit`, `weight-scale.fit`: real FIT files copied from python-fitparse's test suite (MIT licence,
  https://github.com/dtcooper/python-fitparse/tree/master/tests/files). The decoder was cross-checked against fitparse.
- Everything else is synthetic: invented values written in the layouts that Garmin's own support page and published
  parsers describe (Activities.csv header, weight export with the date on its own line, account-export JSON
  `summarizedActivitiesExport` / UDSFile / sleepData). No real personal data.
- `account-export.zip` / `zip64-activity.zip` are made by Python's zipfile (deflate, a nested zip, forced ZIP64 entries)
  so the ZIP reader is checked against an independent writer.
