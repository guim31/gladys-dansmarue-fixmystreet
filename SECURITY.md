# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration needs no account and no key. It reads the location of your
house from Gladys (manifest `location: true`) or the coordinates you type, and
sends them only to the source chosen: `opendata.paris.fr` (DansMaRue, inside
the query of every request), never to the Open311 server (which receives only
dates). It never logs them. Under `/data` it keeps `reports.json`: public
reports of the zone (DansMaRue: the 100 newest of the last 7 days of data;
Open311: those of the last 30 days within the radius) and what was already
seen. The Open311 address is the one you type: only `http` and `https`
addresses without credentials are accepted.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and the third-party services the integration reads (the open data portal of
the City of Paris, FixMyStreet and other Open311 servers).
