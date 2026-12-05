# DansMaRue / FixMyStreet

Diese Integration bringt die Straßenmeldungen rund um dein Zuhause in Gladys: Müll, Graffiti,
abgestellte Gegenstände, Schlaglöcher, defekte Straßenlampen… Zwei Quellen stehen zur Wahl:

- **DansMaRue**, die Melde-App der Stadt Paris, über ihre Open Data;
- **FixMyStreet** (mySociety, Vereinigtes Königreich) oder jeder andere Stadtserver, der **Open311**
  (GeoReport v2) spricht.

Gladys erhält ein Gerät mit der Anzahl der Meldungen der letzten 7 und 30 Tage im Radius, der
neuesten Meldung und einem Zähler pro verfolgtem Typ. Ein Szenen-Auslöser startet bei jeder neuen
Meldung, eine Szenen-Aktion liest die Zahlen als einen Satz vor, und ein Dashboard-Widget listet die
neuesten Meldungen. Die Integration liest nur und reicht nie eine Meldung ein.

Nicht mit der Stadt Paris oder mySociety verbunden.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Internetzugang von Gladys aus: Die Integration liest `opendata.paris.fr` oder den Open311-Server
  über HTTPS. Kein Konto, kein Schlüssel.
- Ein Standort für dein Haus in Gladys (**Einstellungen → Häuser**) oder Koordinaten in der
  Konfiguration.

## Konfiguration

Installiere die Integration (**Integrationen → Von GitHub installieren**, Adresse
`https://github.com/guim31/gladys-dansmarue-fixmystreet`), öffne den Tab **Konfiguration** und fülle
aus:

| Feld                         | Wirkung                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Quelle                       | **DansMaRue (Paris)** oder **FixMyStreet / Open311**.                                                               |
| Open311-Server               | Nur Open311: die Adresse der `requests.json`, mit `jurisdiction_id`, falls nötig. Standardmäßig FixMyStreet.        |
| Breitengrad / Längengrad     | Lass beide leer, um den Standort deines Hauses zu verwenden. Dezimalpunkt oder -komma.                              |
| Radius                       | 100 m bis 5 km. In Paris enthalten 500 m schon Hunderte Meldungen pro Monat. Standard: 500 m.                       |
| Verfolgte DansMaRue-Typen    | Nur DansMaRue. Leer: alle Typen. Jeder gewählte Typ filtert die Meldungen und bekommt einen eigenen 30-Tage-Zähler. |
| Verfolgte Open311-Kategorien | Nur Open311: Wörter der Kategorie (`pothole, fly-tip`), höchstens 8. Jedes Wort filtert und bekommt einen Zähler.   |
| Aktualisierungsintervall     | 15 Minuten bis 3 Stunden. Standard: 30 Minuten.                                                                     |
| Sprache der Namen            | Sprache der Geräte- und Funktionsnamen, der neuesten Meldung und der Szenentexte. Standard: Französisch.            |

Speichere und lege dann das Gerät im Tab **Entdecken** an. Wenn du Radius, Typen oder Mittelpunkt
änderst, bleibt das Gerät erhalten: Seine Zähler werden neu gelesen, ohne den Auslöser zu starten.

## Geräte

Ein Gerät, nach der Quelle benannt:

| Funktion            | Typ    | Wert                                                           |
| ------------------- | ------ | -------------------------------------------------------------- |
| Meldungen (7 Tage)  | Zähler | Meldungen der letzten 7 Tage im Radius.                        |
| Meldungen (30 Tage) | Zähler | Meldungen der letzten 30 Tage im Radius.                       |
| Neueste Meldung     | Text   | Typ, Adresse, Datum und Entfernung der neuesten Meldung.       |
| Datenstand          | Text   | Nur DansMaRue: der neueste Tag der Daten (drei Monate zurück). |
| _Typ_ (30 T.)       | Zähler | Einer pro verfolgtem DansMaRue-Typ oder Open311-Wort.          |

Das Gerät wird von der Integration selbst aktualisiert (ohne Abfrage durch Gladys).

## Widget

**Straßenmeldungen** zeigt die Anzahl der Meldungen der letzten 7 Tage, die 8 neuesten mit Datum,
Entfernung und Adresse (tippe auf eine Zeile für die Details und, bei FixMyStreet, den Link zur
Meldung) und die Quelle mit einer Schaltfläche zu ihrer Website. Eine Einstellung blendet Quelle und
Schaltfläche aus.

## Szenen-Auslöser

**Neue Straßenmeldung in der Nähe** startet einmal für jede noch nicht gesehene Meldung im Radius.
Der optionale Filter **Typ** behält einen DansMaRue-Typ (Open311-Meldungen sind alle „Sonstiges“).
Variablen: die Quelle, der Typ, das Detail, die Adresse, das Datum, die Entfernung in Metern, eine
Zusammenfassung und die FixMyStreet-Seite.

Das erste Lesen nach der Installation oder einer Änderung der Zone startet nichts: Es lernt nur, was
schon da ist.

## Szenen-Aktion

**Straßenmeldungen: Zahlen lesen** liefert `text` (ein Satz: „12 Meldungen in 7 Tagen und 48 in 30
Tagen im Umkreis von 500 m. Neueste: …“), `count_7d` und `count_30d`. Die Aktion schlägt rot fehl, solange
noch nichts gelesen werden konnte.

## Szenen-Beispiele

- Wenn eine neue Meldung vom Typ **Beleuchtung und Strom** eintrifft, eine Nachricht mit der
  Zusammenfassung senden.
- Jeden Montag um 8:00 die Szenen-Aktion ausführen und ihren `text` per Nachricht senden.

## Fehlerbehebung

- **„Kein Mittelpunkt für den Radius“**: Gib deinem Haus einen Standort in **Einstellungen →
  Häuser** oder trage Koordinaten ein.
- **„Die Open311-Adresse ist ungültig“**: Trage die vollständige Adresse der `requests.json` ein,
  beginnend mit `https://`.
- **Die Zähler bleiben bei Open311 leer**: Die Integration liest zuerst den Verlauf der letzten 30
  Tage (etwa eine Stunde bei FixMyStreet). Die Zähler erscheinen, sobald er vollständig gelesen ist.
- **Tagelang nichts Neues bei DansMaRue**: normal. Die Daten erscheinen mit drei Monaten Verspätung,
  einmal am Tag.
- Protokolle: **Integrationen → DansMaRue / FixMyStreet → Protokolle**. Setze `LOG_LEVEL=debug`, um
  jeden Zyklus zu sehen.

## Grenzen

- **DansMaRue ist drei Monate im Rückstand**: Die Stadt Paris veröffentlicht ihre Meldungen „am Tag
  − 3 Monate“. Die 7- und 30-Tage-Fenster enden am neuesten Tag der Daten, angezeigt von der Funktion
  „Datenstand“, und der Auslöser startet, wenn ein neuer Datentag erscheint. Das zeigt, was in deiner
  Straße gemeldet wurde, nicht was heute passiert. Nur Paris. Meldungen sind auf den Tag datiert, ohne
  Uhrzeit.
- **Open311 hat keinen geografischen Filter**: Die Integration liest alle Meldungen des Servers (etwa
  2.500 pro Tag bei FixMyStreet) und behält die im Radius. Die Integration liest schonend (eine Seite pro Zyklus,
  ein paar auf einmal für den Verlauf) und pausiert, wenn der Server darum bittet.
- Der Status einer Meldung (offen, behoben) ist der zum Zeitpunkt des Lesens; er wird nicht verfolgt.
- Die Positionen stammen von den meldenden Personen: Eine Meldung wenige Meter außerhalb des Radius
  kann fehlen, oder umgekehrt.

## Danksagung

- DansMaRue-Daten: [Ville de Paris](https://opendata.paris.fr/explore/dataset/dans-ma-rue/), Open
  Database License (ODbL).
- FixMyStreet: [mySociety](https://www.fixmystreet.com/), über seine öffentliche Open311-API.
- Logos: DansMaRue (Ville de Paris, aus ihrer quelloffenen App) und FixMyStreet (mySociety, aus seinem
  quelloffenen Repository), verwendet, um die Quellen zu benennen.
