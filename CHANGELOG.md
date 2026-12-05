# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-05

### Added

- Street reports around your home from DansMaRue (City of Paris open data,
  three months late) or from FixMyStreet and any Open311 (GeoReport v2)
  server: one device with the reports of the last 7 and 30 days within a
  radius of 100 m to 5 km, the latest report in words, the date of the data
  (DansMaRue) and a 30-day counter per DansMaRue type or Open311 keyword
  followed.
- The centre is the location of your house in Gladys, or coordinates.
- Scene trigger "New street report nearby", filtered by DansMaRue type, with
  the type, detail, address, date, distance and FixMyStreet link as variables.
- Scene action "Street reports: read the counts": one sentence and the
  counts.
- Dashboard widget "Street reports": the newest reports with date, distance
  and address.
- Every text in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-dansmarue-fixmystreet/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-dansmarue-fixmystreet/releases/tag/v1.0.0
