# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-06

### Added

- Solis inverters read through the official SolisCloud Platform API (KeyId and
  secret), one Gladys device per inverter: solar production, production of the
  day and total, grid power, import and export of the day and indexes, house
  consumption, battery level, charge and discharge power and indexes, inverter
  temperature and state. The battery and grid features only for the inverters
  that have them.
- Plants and inverters followed (names, IDs or serial numbers), reading
  interval from 5 minutes.
- Scene triggers: inverter in alarm, inverter offline (normal or abnormal),
  battery drops to a threshold; each one can be limited to an inverter.
- Scene action "Read an inverter": a status sentence and the main values.
- Dashboard widget "Solar", with a setting per optional block.
- "Test the connection" action, and the reason of a failure (key refused, too
  many requests, clock off, SolisCloud unreachable) shown in Gladys.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-soliscloud/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-soliscloud/releases/tag/v1.0.0
