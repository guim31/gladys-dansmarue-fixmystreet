# DansMaRue / FixMyStreet

This integration brings the street reports made around your home into Gladys: litter, graffiti,
abandoned objects, potholes, broken street lights… Two sources are available:

- **DansMaRue**, the reporting app of the City of Paris, through its open data;
- **FixMyStreet** (mySociety, United Kingdom), or any other city server speaking **Open311**
  (GeoReport v2).

Gladys gets one device with the number of reports of the last 7 and 30 days within the radius, the
latest one, and a counter per type you follow. A scene trigger fires on each new report, a scene
action reads the figures as one sentence, and a dashboard widget lists the newest reports. The
integration only reads: it never files a report.

Not affiliated with the City of Paris nor with mySociety.

## Requirements

- Gladys Assistant 5.3.0 or later.
- Internet access from Gladys: the integration reads `opendata.paris.fr` or the Open311 server over
  HTTPS. No account and no key.
- A location for your house in Gladys (**Settings → Houses**), or coordinates typed in the
  configuration.

## Configuration

Install the integration (**Integrations → Install from GitHub**, address
`https://github.com/guim31/gladys-dansmarue-fixmystreet`), open its **Configuration** tab and fill in:

| Field                       | What it does                                                                                                     |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Source                      | **DansMaRue (Paris)** or **FixMyStreet / Open311**.                                                              |
| Open311 server              | Open311 only: the address of `requests.json`, with its `jurisdiction_id` if needed. FixMyStreet by default.      |
| Latitude / longitude        | Leave both empty to use the location of your house. Decimal point or comma.                                      |
| Radius                      | 100 m to 5 km. In Paris, 500 m already holds hundreds of reports a month. Default: 500 m.                        |
| DansMaRue types followed    | DansMaRue only. Empty: every type. Each type chosen filters the reports and gets its own 30-day counter.         |
| Open311 categories followed | Open311 only: words of the category (`pothole, fly-tip`), 8 at most. Each word filters and gets its own counter. |
| Refresh interval            | 15 minutes to 3 hours. Default: 30 minutes.                                                                      |
| Language of the names       | Language of the device and feature names, of the latest report and of the scene texts. Default: French.          |

Save, then create the device in the **Discover** tab. Changing the radius, the types or the centre
keeps the device: its counters are read again from scratch, without firing the trigger.

## Devices

One device, named after the source:

| Feature           | Type    | Value                                                             |
| ----------------- | ------- | ----------------------------------------------------------------- |
| Reports (7 days)  | Counter | Reports of the last 7 days within the radius.                     |
| Reports (30 days) | Counter | Reports of the last 30 days within the radius.                    |
| Latest report     | Text    | Type, address, date and distance of the newest report.            |
| Date of the data  | Text    | DansMaRue only: the newest day of the data (three months behind). |
| _Type_ (30 days)  | Counter | One per DansMaRue type or Open311 word followed.                  |

The device is refreshed by the integration itself (no Gladys polling).

## Widget

**Street reports** shows the number of reports of the last 7 days, the 8 newest ones with date,
distance and address (tap a row for the detail and, on FixMyStreet, the link to the report), and
the source with a button to its site. A setting hides the source and the button.

## Scene trigger

**New street report nearby** fires once for each report not seen before within the radius. The
optional **Type** filter keeps one DansMaRue type (Open311 reports are all "Other"). Variables: the
source, the type, the detail, the address, the date, the distance in metres, a summary and the
FixMyStreet page.

The first reading after installing or changing the zone fires nothing: it only learns what exists.

## Scene action

**Street reports: read the counts** returns `text` (one sentence: "12 reports in 7 days and 48 in 30
days within 500 m. Latest: …"), `count_7d` and `count_30d`. It fails, in red, when nothing could be
read yet.

## Scene examples

- When a new report of type **Lighting and electricity** arrives, send a message with the summary.
- Every Monday at 8:00, run the scene action and send its `text` by message.

## Troubleshooting

- **"No centre for the radius"**: give your house a location in **Settings → Houses**, or type
  coordinates.
- **"The Open311 address is not valid"**: type the full address of `requests.json`, starting with
  `https://`.
- **The counters stay empty with Open311**: the integration first reads the history of the last 30
  days (about an hour on FixMyStreet). The counters appear once it is read in full.
- **Nothing new for days with DansMaRue**: normal. The data are published three months late, once a
  day.
- Logs: **Integrations → DansMaRue / FixMyStreet → Logs**. Set `LOG_LEVEL=debug` for every cycle.

## Limits

- **DansMaRue is three months late**: the City of Paris publishes its reports at "D − 3 months". The
  7- and 30-day windows end at the newest date of the data, shown by the "Date of the data" feature,
  and the trigger fires when a new day of data appears. It tells you what was reported in your
  street, not what happens today. Paris only. Reports are dated by day, without time.
- **Open311 has no geographic filter**: the integration reads every report of the server (about
  1,500 a day on FixMyStreet) and keeps those within the radius. It reads gently (one page a cycle,
  a few at a time for the history), and pauses when the server asks to.
- The status of a report (open, fixed) is the one at the time it was read; it is not followed.
- The positions are those given by the reporters: a report a few metres outside the radius can be
  left out, or the other way round.

## Credits

- DansMaRue data: [Ville de Paris](https://opendata.paris.fr/explore/dataset/dans-ma-rue/), Open
  Database License (ODbL).
- FixMyStreet: [mySociety](https://www.fixmystreet.com/), through its public Open311 API.
- Logos: DansMaRue (Ville de Paris, from its open source app) and FixMyStreet (mySociety, from its
  open source repository), used to name the sources.
