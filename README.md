# Gladys SolisCloud

A [Gladys Assistant](https://gladysassistant.com) external integration that
reads **Solis inverters through SolisCloud**, with the official SolisCloud
Platform API: solar production, energy of the day and total, battery level and
power, grid import and export, house consumption and inverter state, one Gladys
device per inverter, with a dashboard widget, scene triggers (inverter in
alarm, inverter offline, battery below a threshold) and a scene action. Read
only.

> **Developed without the hardware: feedback welcome.** Built against the
> SolisCloud API document (V2.0), real answers from the community clients and a
> simulated SolisCloud, not against a real account. Please report what works and
> what does not on the [Gladys forum](https://community.gladysassistant.com) or
> in the [issues](https://github.com/guim31/gladys-soliscloud/issues).

## Requirements

- Gladys Assistant 5.1.0 or later, with internet access.
- A SolisCloud account and a **SolisCloud API key** (KeyId and secret): ask
  Solis support to enable API access on the account, then copy the key from
  SolisCloud, Account → Basic Settings → API Management.

## Installation

In Gladys, **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-soliscloud`. Fill in the KeyId and the
secret, run **Test the connection**, and add the inverters from the
**Discovery** tab. The user documentation is in [docs/en.md](docs/en.md)
(also in [French](docs/fr.md), [German](docs/de.md) and
[Spanish](docs/es.md)).

## How it works

- `POST /v1/api/inverterList` lists the inverters at start, on a scan and on a
  configuration change; `POST /v1/api/inverterDetail` reads each inverter added
  in Gladys at the configured interval (5 minutes minimum: SolisCloud refreshes
  its data every 5 minutes).
- Every call is signed (HMAC-SHA1 of the method, Content-MD5, type, date and
  path, as the API document describes), spaced to stay under the limit of 2
  requests per second, and never retried in a loop on a 429.
- Units are read from the API (`kW`, `MWh`...), signs follow
  [gladys-solarman](https://github.com/guim31/gladys-solarman) (grid power
  positive when importing, battery power positive when discharging), and the
  feature keys and names are the same.

## Limits

- Values at most every 5 minutes, as SolisCloud. For a local reading of a
  Solis inverter with a Solarman stick, see gladys-solarman.
- Read only: no inverter setting can be changed.
- The sign of the grid power (`psum`) and the error answered to a wrong key
  are not documented by Solis: they follow the community clients, and were not
  checked on a real account.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and a fake SolisCloud
(`tools/fake-soliscloud.mjs`) that checks the signature, the Content-MD5, the
date and the request rate like the real API. `tools/docker-check.mjs` runs the
same checks inside the image, in the Gladys sandbox constraints.

## Credits

Request signing and field meanings after
[soliscloud_api](https://github.com/hultenvp/soliscloud_api) (MIT) and
[solis-sensor](https://github.com/hultenvp/solis-sensor) (Apache 2.0) by Peter
van Hulten; the string inverter fixture is a real answer from the soliscloud_api
test data. Cover: the official Solis logo (as published in
[home-assistant/brands](https://github.com/home-assistant/brands)). Built from the official
[integration template](https://github.com/GladysAssistant/integration-template-js).

Not affiliated with Solis (Ginlong Technologies). Licensed under the Apache
License 2.0.
