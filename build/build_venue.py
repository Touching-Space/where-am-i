"""Build web/data/venue.json from the traced floor plans, the OSM extract and the
competition's synthetic sandbox programme.

Run from the repository root:
  uv run python build/build_venue.py
The sandbox programme goes in sources/programme/sandbox.json (downloaded from the
competition site; not in the repository).
"""
import json
import math
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from shapely.geometry import LineString, Polygon, box, mapping
from shapely.ops import linemerge, unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from venue_geometry import LEVELS  # noqa: E402

FT = 0.3048


def r1(v):
    return round(v, 1)


# ---------------------------------------------------------------- floors
def floor_to_json(L):
    cx0, cy0, cx1, cy1 = L["crop"]
    s = L["ft_per_px"]

    def P(pt):
        return [r1((pt[0] - cx0) * s), r1((pt[1] - cy0) * s)]

    feats = []
    for a in L["areas"]:
        f = {"name": a["name"], "kind": a["kind"], "stage": a["stage"],
             "poly": [P(p) for p in a["poly"]], "desc": a.get("desc", "")}
        if "sqft" in a:
            f["sqft"] = a["sqft"]
        if "seats" in a:
            f["seats"] = a["seats"]
        feats.append(f)
    side_of = {}
    for code, (x0, x1, y0, y1, sqft, seats) in L["rooms"].items():
        ymid = (y0 + y1) / 2
        side = "river side" if ymid < (cy0 + cy1) / 2 else "city side"
        side_of[code] = side
        feats.append({"name": f"Room {code}", "code": code, "kind": "room", "stage": 2,
                      "poly": [P(p) for p in [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]],
                      "sqft": sqft, "seats": seats,
                      "desc": f"meeting room on the {side}"})
    for name, kind, x, y in L["facilities"]:
        feats.append({"name": name, "kind": kind, "stage": 3, "point": P([x, y]),
                      "r": 9 if L["ft_per_px"] < 1.2 else 14, "desc": ""})
    blocks = [{"key": k, "label": lab, "rooms": rooms} for k, lab, rooms in L["blocks"]]
    return {"id": L["id"], "name": L["name"], "short": L["short"], "units": "ft",
            "size": [r1((cx1 - cx0) * s), r1((cy1 - cy0) * s)],
            "top": "Allegheny River", "summary": L["summary"],
            "features": feats, "blocks": blocks}


# ---------------------------------------------------------------- outdoor
HOTEL = re.compile(r"Hotel|Inn|Suites|Westin|Courtyard|Renaissance|Marriott|Hilton|Omni", re.I)
STAGE1_NAMES = {"David L. Lawrence Convention Center", "Pittsburgh Union Station",
                "Senator John Heinz History Center",
                "David L. Lawrence Convention Center Parking Garage"}


def outdoor_to_json():
    ssg = json.loads((ROOT / "data" / "dlcc_outdoor_ssg.json").read_text())
    w, s, e, n = ssg["bbox"]
    lat0 = (s + n) / 2
    kx = 111320.0 * math.cos(math.radians(lat0))
    ky = 111320.0

    def P(lat, lon):
        return [r1((lon - w) * kx), r1((n - lat) * ky)]

    W, H = (e - w) * kx, (n - s) * ky
    frame = box(0, 0, W, H)
    feats = []

    # river
    sw = json.loads((ROOT / "data" / "streets_water.json").read_text())
    polys = []
    for el in sw["elements"]:
        t = el.get("tags", {})
        if t.get("natural") != "water":
            continue
        rings = []
        if el["type"] == "way":
            rings = [el["geometry"]]
        else:
            rings = [m["geometry"] for m in el.get("members", []) if m.get("role") == "outer" and "geometry" in m]
        for ring in rings:
            pts = [P(g["lat"], g["lon"]) for g in ring]
            if len(pts) >= 4:
                pg = Polygon(pts).buffer(0)
                if not pg.is_empty:
                    polys.append(pg)
    # relation outer members come as open segments; merge them
    for el in sw["elements"]:
        if el["type"] == "relation" and el.get("tags", {}).get("natural") == "water":
            segs = [LineString([P(g["lat"], g["lon"]) for g in m["geometry"]])
                    for m in el.get("members", []) if m.get("role") == "outer" and "geometry" in m]
            merged = linemerge(segs)
            lines = [merged] if merged.geom_type == "LineString" else list(merged.geoms)
            for ln in lines:
                if ln.is_ring:
                    polys.append(Polygon(ln.coords).buffer(0))
    if polys:
        river = unary_union(polys).intersection(frame)
        geoms = [river] if river.geom_type == "Polygon" else [g for g in getattr(river, "geoms", []) if g.geom_type == "Polygon"]
        for g in geoms:
            if g.area > 2000:
                feats.append({"name": "Allegheny River", "kind": "water", "stage": 1,
                              "poly": [[r1(x), r1(y)] for x, y in g.exterior.coords],
                              "desc": "the river, north of the convention center"})

    # streets
    by_name = {}
    for el in sw["elements"]:
        t = el.get("tags", {})
        if el["type"] == "way" and "highway" in t and t.get("name"):
            ln = LineString([P(g["lat"], g["lon"]) for g in el["geometry"]]).intersection(frame)
            if not ln.is_empty:
                by_name.setdefault(t["name"], []).append(ln)
    for name, parts in by_name.items():
        u = unary_union(parts)
        merged = u if u.geom_type == "LineString" else linemerge(u)
        lines = [merged] if merged.geom_type == "LineString" else list(merged.geoms)
        major = name in {"Penn Avenue", "Liberty Avenue", "Fort Duquesne Boulevard", "10th Street", "11th Street", "9th Street"}
        feats.append({"name": name, "kind": "street", "stage": 1 if major else 2,
                      "lines": [[[r1(x), r1(y)] for x, y in l.coords] for l in lines if l.length > 15],
                      "desc": "street"})

    # buildings, parks, POIs
    seen = set()
    for nd in sorted(ssg["nodes"], key=lambda x: -(x.get("importance") or 0)):
        name = nd.get("name")
        if not name:
            continue
        g = nd["geometry"]
        key = (name, nd["entity_type"])
        if key in seen:
            continue
        seen.add(key)
        if nd["entity_type"] == "poi" or not g.get("simplified_polygon"):
            c = g["centroid"]
            stage = 1 if name in STAGE1_NAMES else 3
            feats.append({"name": name, "kind": "poi", "stage": stage, "point": P(c[0], c[1]), "r": 12,
                          "desc": nd["category"].rstrip("s").lower()})
            continue
        poly = [P(lat, lon) for lat, lon in g["simplified_polygon"]]
        if len(poly) < 3:
            continue
        stage = 1 if (name in STAGE1_NAMES or HOTEL.search(name)) else 2
        kind = "park" if nd["entity_type"] == "park" else ("venue" if "Convention Center" in name and "Garage" not in name else "building")
        if "Westin" in name:
            stage = 1
        desc = "hotel" if HOTEL.search(name) else nd["category"].rstrip("s").lower()
        if kind == "venue":
            desc = "the CHI 2027 venue"
        if "Westin" in name:
            desc = "hotel, connected to the convention center by an indoor walkway at Level Three"
        feats.append({"name": name, "kind": kind, "stage": stage, "poly": poly, "desc": desc})

    summary = (
        "Around the venue. North is at the top. The Allegheny River runs along the top. "
        "The convention center is the large building along the river, on Fort Duquesne Boulevard, between 10th and 11th Streets. "
        "The Westin hotel is just south of it, across Penn Avenue, on the left. "
        "Union Station and the Greyhound station are to the east, at the right edge."
    )
    return {"id": "OUT", "name": "Around the venue", "short": "Outside", "units": "m",
            "size": [r1(W), r1(H)], "top": "North", "summary": summary,
            "features": feats, "blocks": [],
            "attribution": "Map data from OpenStreetMap contributors, ODbL"}


# ---------------------------------------------------------------- programme
def programme(room_codes):
    d = json.loads((ROOT / "sources" / "programme" / "sandbox.json").read_text())
    tz = timezone.utc  # sandbox startDate already holds local wall-clock time
    slots = {t["id"]: t for t in d["timeSlots"]}
    types = {t["id"]: t.get("displayName") or t["name"] for t in d["contentTypes"]}
    rooms = {}
    for r in d["rooms"]:
        m = re.fullmatch(r"G(\d{3})", r["name"])
        if m and m.group(1) in room_codes:
            rooms[r["id"]] = m.group(1)
    days = sorted({datetime.fromtimestamp(slots[s["timeSlotId"]]["startDate"] / 1000, tz).date()
                   for s in d["sessions"] if s.get("timeSlotId") in slots})
    chi27 = datetime(2027, 5, 10).date()
    day_map = {dd: chi27 + timedelta(days=i) for i, dd in enumerate(days[:5])}
    out = {}
    for s in d["sessions"]:
        code = rooms.get(s.get("roomId"))
        sl = slots.get(s.get("timeSlotId"))
        if not code or not sl:
            continue
        st = datetime.fromtimestamp(sl["startDate"] / 1000, tz)
        en = datetime.fromtimestamp(sl["endDate"] / 1000, tz)
        if st.date() not in day_map:
            continue
        day = day_map[st.date()]
        out.setdefault(code, []).append({
            "day": day.strftime("%A %-d %B"), "date": day.isoformat(),
            "start": st.strftime("%H:%M"), "end": en.strftime("%H:%M"),
            "title": s["name"], "type": types.get(s.get("typeId"), "")})
    for v in out.values():
        v.sort(key=lambda x: (x["date"], x["start"]))
    return {"note": ("Sample sessions from the competition's synthetic sandbox programme, "
                     "assigned to Pittsburgh rooms by room number for this prototype. "
                     "The real CHI 2027 programme is published in April 2027."),
            "licence": d["cc_licence"], "rooms": out}


def main():
    floors = [floor_to_json(L) for L in LEVELS]
    codes = {c for L in LEVELS for c in L["rooms"]}
    venue = {
        "title": "David L. Lawrence Convention Center, Pittsburgh",
        "source": ("Floor plans simplified from the venue's 2023 floor plan booklet "
                   "(pittsburghcc.com). Shapes are approximate; room numbers, areas and seat counts are copied from it."),
        "maps": [outdoor_to_json()] + floors,
        "programme": programme(codes),
    }
    out = ROOT / "web" / "data" / "venue.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(venue, ensure_ascii=False, separators=(",", ":")))
    print(out, out.stat().st_size // 1024, "KB")
    for m in venue["maps"]:
        print(m["id"], len(m["features"]), "features", "stages", {k: sum(1 for f in m["features"] if f["stage"] == k) for k in (1, 2, 3)})
    print("programme rooms:", len(venue["programme"]["rooms"]), "sessions:", sum(len(v) for v in venue["programme"]["rooms"].values()))


if __name__ == "__main__":
    main()
