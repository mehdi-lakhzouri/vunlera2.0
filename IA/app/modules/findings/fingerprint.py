"""Decides that two alerts of a target are about the same thing.

Two alerts are the same finding when the same alert of the same rule was raised

- for a header, a cookie or another setting of the whole site: on the same origin, for the
  same parameter;
- for anything else: on the same page, with the same method, for the same parameter.

A page is its path, and the names of the parameters of its query when the alert has no
parameter of its own. This is how ZAP identifies a node of its site tree. The values, the
evidence and the attack change from one scan to the next, so they do not count.

In doubt two alerts stay apart: `/users/1` and `/users/2`, `/a` and `/a/`, GET and POST.
"""

import hashlib
import json
from dataclasses import dataclass
from urllib.parse import SplitResult, urlsplit

from app.modules.findings.enums import FindingSource
from app.modules.scans.tables import ScanAlert

# Part of every fingerprint. Another way to compute it needs another version, and a new
# computation of what is stored.
_VERSION = "v1"

# The passive rules that ZAP marks "SYSTEMIC": they judge the configuration of a site, on
# every page they see. From the sources of ZAP 2.17, and not from the catalog, which each
# synchronization can change: a fingerprint must not.
_OF_THE_SITE = frozenset(
    {3, 10009, 10010, 10011, 10015, 10017, 10019, 10020, 10021, 10024, 10025, 10029, 10030}
    | {10032, 10033, 10035, 10036, 10037, 10038, 10039, 10040, 10049, 10050, 10052, 10054}
    | {10055, 10056, 10061, 10063, 10096, 10098, 10109, 10202, 90003, 90004, 90005, 90011}
    | {90033}
)
# Every script raises its alerts under the number of the scanner that runs it.
_SCRIPTS = frozenset({50000, 50001})
_DEFAULT_PORTS = {"http": ":80", "https": ":443"}


@dataclass(frozen=True, slots=True)
class Identity:
    fingerprint: str
    url: str
    method: str | None
    param: str | None


def identify(alert: ScanAlert) -> Identity:
    of_the_site = alert.plugin_id in _OF_THE_SITE
    method = None if of_the_site else alert.method.upper() or None
    url = _place(alert.url, of_the_site=of_the_site, with_names=alert.param is None)
    # The reference usually tells which alert of the rule it is. Here only the name does:
    # for a script, and for the report of an old ZAP.
    unnamed = alert.alert_ref == str(alert.plugin_id)
    name = alert.name if unnamed and (of_the_site or alert.plugin_id in _SCRIPTS) else None
    parts = [_VERSION, FindingSource.ZAP, alert.alert_ref, name, url, method, alert.param]
    # JSON, so that no value can pass for two.
    digest = hashlib.sha256(json.dumps(parts).encode()).hexdigest()
    return Identity(digest, url, method, alert.param)


def _place(url: str, *, of_the_site: bool, with_names: bool) -> str:
    try:
        parts = urlsplit(url)
    except ValueError:
        return url
    if not parts.netloc:
        return url
    origin = _origin(parts)
    if of_the_site:
        return origin
    page = f"{origin}{parts.path or '/'}"
    if with_names and (names := {p.partition("=")[0] for p in parts.query.split("&")} - {""}):
        page = f"{page}?{'&'.join(sorted(names))}"
    # The pages of an application that runs in the browser: #/login
    route = parts.fragment.partition("?")[0]
    return f"{page}#{route}" if route.startswith(("/", "!/")) else page


def _origin(parts: SplitResult) -> str:
    host = parts.netloc.lower().removesuffix(_DEFAULT_PORTS.get(parts.scheme, ""))
    return f"{parts.scheme}://{host}"
