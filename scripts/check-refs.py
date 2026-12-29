#!/usr/bin/env python3
"""Check every ATT&CK and ATLAS ID in the site's HTML against MITRE's current data.

Usage: python3 -I check-refs.py <folder with .html files>
Exits 1 if an ID is unknown, revoked or deprecated. It does not judge whether a
valid ID suits the scenario beside it: a person or QA still has to read that.
"""
import json, pathlib, re, sys, time, urllib.error, urllib.request

ATTACK = "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/{0}-attack/{0}-attack.json"
# ATLAS-latest.yaml holds only the name of the newest file. dist/ATLAS.yaml is deprecated.
ATLAS = "https://raw.githubusercontent.com/mitre-atlas/atlas-data/main/dist/v6/"
ID = re.compile(r"\b(?:AML\.)?T\d{4}(?:\.\d{3})?\b")


def fetch(url, tries=5):
    """Download, and try again when the server is busy. The last failure still stops the check."""
    for n in range(1, tries + 1):
        try:
            with urllib.request.urlopen(url, timeout=300) as r:
                return r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or n == tries:
                raise
            print(f"HTTP {e.code} from {url}, try {n} of {tries}", file=sys.stderr)
            time.sleep(10 * n)


def attack_id(obj):
    for ref in obj.get("external_references", []):
        if ref.get("source_name", "").startswith("mitre"):
            return ref.get("external_id")


known = {}
for domain in ("enterprise", "mobile", "ics"):
    objects = {o["id"]: o for o in json.loads(fetch(ATTACK.format(domain)))["objects"]}
    replaced = {o["source_ref"]: o["target_ref"] for o in objects.values()
                if o["type"] == "relationship" and o["relationship_type"] == "revoked-by"}
    for o in objects.values():
        if o["type"] == "x-mitre-collection":
            print(f"ATT&CK {domain} v{o.get('x_mitre_version')}")
        if o["type"] != "attack-pattern":
            continue
        new = objects.get(replaced.get(o["id"]))
        active = not (o.get("revoked") or o.get("x_mitre_deprecated"))
        note = f"retired, now {attack_id(new)} {new['name']}" if new else "retired"
        if active or attack_id(o) not in known:
            known[attack_id(o)] = "" if active else note
newest = fetch(ATLAS + "ATLAS-latest.yaml").strip()
if not re.fullmatch(r"ATLAS-\d{4}\.\d{2}(?:\.\d+)?\.yaml", newest):
    sys.exit(f"ATLAS-latest.yaml does not name a data file: {newest[:80]!r}")
atlas = set(re.findall(r"^\s*(?:- )?id: (AML\.T\d{4}(?:\.\d{3})?)\s*$", fetch(ATLAS + newest), re.M))
if len(atlas) < 100:
    sys.exit(f"{newest} has only {len(atlas)} technique IDs, so its format may have changed")
print(f"{newest}: {len(atlas)} techniques")
known.update(dict.fromkeys(atlas, ""))

seen = bad = 0
for page in sorted(pathlib.Path(sys.argv[1]).glob("**/*.html")):
    for tid in sorted(set(ID.findall(page.read_text(encoding="utf-8")))):
        seen += 1
        problem = known.get(tid, "unknown ID")
        if problem:
            bad += 1
            print(f"{page.name}: {tid}: {problem}")
print(f"{seen} page/ID pairs checked, {bad} to fix")
sys.exit(1 if bad or not seen else 0)
