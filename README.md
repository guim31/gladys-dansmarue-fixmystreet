# DansMaRue / FixMyStreet for Gladys Assistant

The street reports made around your home in [Gladys Assistant](https://gladysassistant.com):
litter, graffiti, abandoned objects, potholes, broken street lights… from **DansMaRue**, the
reporting app of the City of Paris (open data), or from **FixMyStreet** (mySociety, UK) and any
other **Open311** (GeoReport v2) server. No account, no API key. Read only: the integration never
files a report.

Not affiliated with the City of Paris nor with mySociety.

## Features

- **One device** for the followed source: reports of the last 7 and 30 days within a radius of
  100 m to 5 km around your house (or coordinates), the latest report in words (type, address, date,
  distance), and a 30-day counter per DansMaRue type or Open311 keyword followed. With history.
- **Scene trigger**: a new report within the radius, filtered by DansMaRue type, with its details as
  scene variables (type, detail, address, date, distance, FixMyStreet link).
- **Scene action**: the counts and the latest report as one sentence, to send by message or have
  read aloud.
- **Dashboard widget**: the newest reports with date, distance and address, and a link to each
  FixMyStreet report.
- DansMaRue types translated into English, French, German and Spanish; every text of the
  integration in these four languages.

## Requirements

- Gladys Assistant 5.3 or later.
- Internet access from the Gladys host (`opendata.paris.fr`, or the Open311 server).
- A location for your house in Gladys, or coordinates in the configuration.

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter
   `https://github.com/guim31/gladys-dansmarue-fixmystreet` (or install it from the catalog once it
   is listed). The install screen shows the **location** access it asks for (the centre of the
   radius).
2. In **Configuration**, choose the source, the radius and optionally the types, then save.
3. Open the **Discover** tab and add the device.

The user guide is in [`docs/en.md`](docs/en.md) ([français](docs/fr.md), [Deutsch](docs/de.md),
[español](docs/es.md)); Gladys links it from the Configuration screen.

## How it works

```
Integration container ──HTTPS──▶ opendata.paris.fr   (Explore API v2.1, dataset dans-ma-rue)
                      ──HTTPS──▶ Open311 server       (…/requests.json, FixMyStreet by default)
      │ SDK (WebSocket + host API)
      ▼
Gladys core ── device, states, scene events, scene action, widget
```

- **DansMaRue**: the dataset holds the reports **three months late** ("à J − 3 mois"), dated by day,
  rebuilt every morning. Each cycle reads the time of the last rebuild (one small request); when it
  changed, four more: the newest date of the data, the counts per type over 30 and 7 days, and the
  100 newest reports of the 7 days. The radius and the types are filtered by the server
  (`within_distance`, `type IN`). The windows end at the newest date of the data, not today.
- **Open311**: the standard has no geographic filter. Each cycle reads the reports requested since
  the newest one read (one page on FixMyStreet, about 1,500 reports a day for the UK) and keeps those
  within the radius, for 30 days, under `/data`. The 30-day history of a new zone is read backwards,
  a few pages every 5 minutes (about an hour on FixMyStreet); the counters appear once their window
  is read in full. Both the bare array of the specification and FixMyStreet's `service_requests`
  wrapper are read; the coordinates may be numbers or strings.
- The device is published with `should_poll: false` and refreshed by the container's own timer
  (GladysAssistant/Gladys#3198). A 429 pauses the requests for the time the server asks.

## Limitations

- DansMaRue is three months behind, Paris only, dated by day.
- Open311 reports are kept as first read: their later status (fixed, closed) is not followed.
- Tested for real against `opendata.paris.fr`, FixMyStreet and San Francisco 311, and against the
  SDK's fake Gladys; not yet on a real Gladys instance: feedback welcome.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys, a fake DansMaRue and a fake Open311 server serving real
answers recorded on 05/12/2026 (`test/fixtures/`): never the network.

## Credits

- DansMaRue data: [Ville de Paris](https://opendata.paris.fr/explore/dataset/dans-ma-rue/), Open
  Database License (ODbL).
- FixMyStreet: [mySociety](https://www.fixmystreet.com/), through its public
  [Open311 API](https://www.fixmystreet.com/open311). Please keep the refresh interval reasonable.
- Cover: the DansMaRue logo from the City of Paris' open source app
  ([lutece-secteur-public/espacepublic-mobileapp-dansmarue-android](https://github.com/lutece-secteur-public/espacepublic-mobileapp-dansmarue-android))
  and the FixMyStreet logo from [mysociety/fixmystreet](https://github.com/mysociety/fixmystreet),
  used to name the sources.
- No Home Assistant integration covers these services; built on the
  [Gladys integration SDK](https://github.com/GladysAssistant/integration-sdk-js) and the official
  JavaScript template.

## License

[Apache 2.0](LICENSE).
