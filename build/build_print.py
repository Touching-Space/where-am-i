"""Make 3D-printable tactile maps with braille keys from web/data/venue.json,
so the printed map and the touch map in the browser come from one data file.

  cd chi2027_venue && uv run python build/build_print.py

Writes web/print/<name>.stl, <name>_legend.txt and <name>_preview.png.
Sizes follow common tactile-graphics practice: braille dots 1.5 mm across,
0.8 mm high, 2.5 mm apart in a cell, cells 6.2 mm apart.
"""
import json
from pathlib import Path

import numpy as np
import trimesh
from shapely.affinity import rotate
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "print"
OUT.mkdir(parents=True, exist_ok=True)

PLATE_W = 215.0          # mm, map area width; plate stays within a 250 x 210 mm print bed
MARGIN, BOTTOM = 10.0, 16.0
BASE = 2.0               # base plate thickness
DOT_D, DOT_H, DOT_SP, CELL_SP = 1.5, 0.8, 2.5, 6.2

H = {  # raised height above the base, mm
    "room": 2.2, "lecture": 2.2, "ballroom": 1.6, "hall": 1.2, "venue": 2.6, "building": 1.6,
    "wall": 1.4, "street": 1.0, "fac": 3.0,
}

LETTERS = {c: d for c, d in zip("abcdefghijklmnopqrstuvwxyz", [
    "1", "12", "14", "145", "15", "124", "1245", "125", "24", "245", "13", "123", "134", "1345", "135",
    "1234", "12345", "1235", "234", "2345", "136", "1236", "2456", "1346", "13456", "1356"])}
NUMSIGN = "3456"
UNI = {}
for c, d in LETTERS.items():
    UNI[c] = chr(0x2800 + sum(1 << (int(k) - 1) for k in d))


def braille_cells(text):
    cells, num = [], False
    for ch in text.lower():
        if ch.isdigit():
            if not num:
                cells.append(NUMSIGN)
                num = True
            cells.append(LETTERS["abcdefghij"[(int(ch) - 1) % 10]])
        elif ch == " ":
            cells.append("")
            num = False
        elif ch in LETTERS:
            cells.append(LETTERS[ch])
            num = False
    return cells


def braille_unicode(text):
    return "".join(chr(0x2800 + sum(1 << (int(k) - 1) for k in c)) if c else " " for c in braille_cells(text))


DOT_OFF = {"1": (0, 0), "2": (0, 1), "3": (0, 2), "4": (1, 0), "5": (1, 1), "6": (1, 2)}


class Builder:
    def __init__(self):
        self.meshes = []
        self.preview = []  # (shapely geom, height)
        self.clip = None  # map area; raised features are cut to it

    def slab(self, geom, z0, h):
        if geom.is_empty or h <= 0:
            return
        if self.clip is not None:
            geom = geom.intersection(self.clip)
        geoms = [geom] if geom.geom_type == "Polygon" else [g for g in getattr(geom, "geoms", []) if g.geom_type == "Polygon"]
        for g in geoms:
            g = g.buffer(0)
            if g.is_empty or g.area < 0.05:
                continue
            m = trimesh.creation.extrude_polygon(g, h)
            m.apply_translation([0, 0, z0])
            self.meshes.append(m)
            self.preview.append((g, z0 + h))

    def dot(self, x, y, z):
        s = trimesh.creation.icosphere(subdivisions=2, radius=DOT_D / 2)
        s.apply_scale([1, 1, DOT_H / (DOT_D / 2)])
        s.apply_translation([x, y, z])
        self.meshes.append(s)
        self.preview.append((Point(x, y).buffer(DOT_D / 2), z + DOT_H))

    def braille(self, text_or_cells, x, y, z):
        """x, y = top-left of the first cell, in plate mm (y up)."""
        cells = braille_cells(text_or_cells) if isinstance(text_or_cells, str) else text_or_cells
        for i, cell in enumerate(cells):
            for d in cell:
                cx, cy = DOT_OFF[d]
                self.dot(x + i * CELL_SP + cx * DOT_SP, y - cy * DOT_SP, z)
        return len(cells) * CELL_SP

    def texture_ridges(self, poly, z0, angle=45, spacing=3.0, width=0.8, h=0.6):
        minx, miny, maxx, maxy = poly.bounds
        L = max(maxx - minx, maxy - miny) * 2
        cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
        lines = [LineString([(cx - L, cy + t), (cx + L, cy + t)]) for t in np.arange(-L, L, spacing)]
        ml = rotate(MultiLineString(lines), angle, origin=(cx, cy))
        self.slab(ml.intersection(poly.buffer(-0.8)).buffer(width / 2, cap_style=2), z0, h)

    def texture_dots(self, poly, z0, spacing=4.0, r=0.6, h=0.5):
        minx, miny, maxx, maxy = poly.bounds
        inner = poly.buffer(-1.0)
        pts = [Point(x, y) for x in np.arange(minx + 2, maxx, spacing) for y in np.arange(miny + 2, maxy, spacing)]
        bumps = unary_union([p.buffer(r) for p in pts if inner.contains(p)])
        self.slab(bumps, z0, h)

    def save(self, path):
        mesh = trimesh.util.concatenate(self.meshes)
        mesh.export(path)
        return mesh


def feature_geom(f, T):
    if "poly" in f:
        return Polygon([T(p) for p in f["poly"]]).buffer(0)
    if "point" in f:
        return Point(T(f["point"]))
    return MultiLineString([[T(p) for p in l] for l in f["lines"]])


def can_fit_cell(poly, inset=1.2):
    c = poly.representative_point()
    cell = box(c.x - 2.2, c.y - 3.6, c.x + 2.2 + DOT_SP, c.y + 3.6)
    return poly.buffer(-0.3).contains(cell), c


def build_map(m, stem):
    W, Hh = m["size"]
    k = PLATE_W / W
    map_h = Hh * k
    plate_h = MARGIN + map_h + BOTTOM
    plate_w = PLATE_W + 2 * MARGIN

    def T(p):  # map units (y down) -> plate mm (y up)
        return (MARGIN + p[0] * k, BOTTOM + (Hh - p[1]) * k)

    B = Builder()
    top = BASE
    B.slab(box(0, 0, plate_w, plate_h), 0, BASE)
    # orientation notch: raised triangle at the top-left corner
    B.slab(Polygon([(1.5, plate_h - 1.5), (9, plate_h - 1.5), (1.5, plate_h - 9)]), top, 1.5)
    B.clip = box(MARGIN, BOTTOM, MARGIN + PLATE_W, BOTTOM + map_h)

    legend_rows, keys = [], iter("abcdefghijklmnopqrstuvwxyz")
    feats = [f for f in m["features"] if f["stage"] <= 2 or f["kind"] in ("restroom", "elevator")]
    geoms = {id(f): feature_geom(f, T) for f in feats}
    polys = [geoms[id(f)] for f in feats if "poly" in f and f["kind"] not in ("water", "park", "street")]

    # building edge (floors): a raised wall around everything
    if m["units"] == "ft" and polys:
        outline = unary_union([p.buffer(0.6) for p in polys]).buffer(0.8).buffer(-0.8)
        wall = outline.exterior if outline.geom_type == "Polygon" else unary_union([g.exterior for g in outline.geoms])
        B.slab(wall.buffer(0.6), top, H["wall"])

    room_keys = {}
    for blk in m.get("blocks", []):
        key = next(keys)
        legend_rows.append((key, f"{blk['label']}, left to right: " + ", ".join(blk["rooms"])))
        room_keys[blk["rooms"][0]] = key

    for f in feats:
        g, kind = geoms[id(f)], f["kind"]
        if kind in ("room", "lecture"):
            B.slab(g.buffer(-0.45), top, H["room"])
        elif kind in ("ballroom", "hall", "venue", "building"):
            B.slab(g.buffer(-0.45), top, H[kind])
        elif kind in ("below", "service"):
            B.texture_ridges(g, top, angle=45)
        elif kind in ("terrace", "park"):
            B.texture_dots(g, top)
        elif kind == "water":
            B.texture_ridges(g, top, angle=0, spacing=2.5)
        elif kind == "street":
            B.slab(g.buffer(0.8, cap_style=1), top, H["street"])
        elif kind == "restroom":
            B.slab(g.buffer(1.6), top, H["fac"])
        elif kind == "elevator":
            c = g
            B.slab(box(c.x - 1.6, c.y - 1.6, c.x + 1.6, c.y + 1.6), top, H["fac"])
        elif kind == "poi":
            B.slab(g.buffer(1.2), top, 2.0)

    # braille keys
    labelled = set()
    for f in feats:
        g = geoms[id(f)]
        if f.get("code") in room_keys:
            z = top + H["room"]
            minx, miny, maxx, maxy = g.bounds
            B.braille([LETTERS[room_keys[f["code"]]]], (minx + maxx) / 2 - DOT_SP / 2, (miny + maxy) / 2 + DOT_SP, z)
            continue
        if f.get("code") or f["kind"] in ("restroom", "elevator", "street") or f["stage"] > 1 or "poly" not in f:
            continue
        if f["name"] in labelled:
            continue
        ok, c = can_fit_cell(g)
        if not ok:
            continue
        key = next(keys, None)
        if key is None:
            break
        labelled.add(f["name"])
        z = top + (H.get(f["kind"], 0) if f["kind"] in H else 0) + (0.6 if f["kind"] in ("below", "service", "terrace", "park", "water") else 0)
        if f["kind"] in ("below", "service", "terrace", "park", "water"):
            # clear the texture under the label so the dots read cleanly
            B.slab(box(c.x - 3.2, c.y - 4.6, c.x + 3.2 + DOT_SP, c.y + 4.6), top, 0.6)
        B.braille([LETTERS[key]], c.x - DOT_SP / 2, c.y + DOT_SP, z)
        legend_rows.append((key, f["name"]))

    title = {"OUT": "chi venue area", "L1": "level 1", "L2": "level 2", "L3": "level 3", "L4": "level 4"}[m["id"]]
    B.braille(title, MARGIN, BOTTOM - 5, top)
    mesh = B.save(OUT / f"{stem}.stl")
    # compact indexed mesh for the in-browser 3D viewer (0.01 mm grid)
    m2 = mesh.copy(); m2.merge_vertices()
    q = np.round(m2.vertices * 100).astype(int)
    (OUT / f"{stem}_mesh.json").write_text(json.dumps({"scale": 0.01, "v": q.ravel().tolist(), "f": m2.faces.ravel().tolist()}, separators=(",", ":")))

    # legend text (for an embosser or a sighted helper)
    lines = [f"Where Am I, printed map: {m['name']} ({title})", braille_unicode(title), "",
             f"Plate {plate_w:.0f} x {plate_h:.0f} mm. Raised triangle = top left corner. Top edge = {m['top']}.",
             "Tall blocks = meeting rooms. Lower blocks = ballroom or halls. Diagonal ridges = area you cannot enter (open to the floor below, or staff only).",
             "Small bumps = terrace or park. Horizontal ridges = river. Round posts = restrooms. Square posts = elevators.",
             "Raised line around the edge = outside wall of the building. Flat floor between shapes = public corridors.", "",
             "Keys (one braille letter on the map):"]
    for key, text in legend_rows:
        lines.append(f"{UNI[key]}  {key}: {text}  |  {braille_unicode(text)}")
    lines.append("")
    lines.append("Source: " + m.get("attribution", "venue floor plan booklet 2023, simplified"))
    (OUT / f"{stem}_legend.txt").write_text("\n".join(lines), encoding="utf-8")
    (OUT / f"{stem}_legend.json").write_text(json.dumps({
        "title": title, "title_braille": braille_unicode(title),
        "plate_mm": [round(plate_w), round(plate_h)], "top": m["top"],
        "symbols": [
            ["Raised triangle", "top left corner"],
            ["Raised line around the edge", "outside wall of the building"],
            ["Tall block", "meeting room"], ["Lower block", "ballroom, hall or building"],
            ["Diagonal ridges", "area you cannot enter: open to the floor below, or staff only"],
            ["Small bumps", "terrace or park"], ["Horizontal ridges", "river"],
            ["Round post", "restrooms"], ["Square post", "elevator"],
            ["Flat floor", "public corridor"]],
        "keys": [{"key": k, "braille": UNI[k], "text": t, "text_braille": braille_unicode(t)} for k, t in legend_rows],
    }, ensure_ascii=False), encoding="utf-8")

    # preview image: top view shaded by height
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import PathPatch
    from matplotlib.path import Path as MPath

    def patch(g, color):
        verts, codes = [], []
        for ring in [g.exterior, *g.interiors]:
            xy = np.asarray(ring.coords)
            verts += xy.tolist(); codes += [MPath.MOVETO] + [MPath.LINETO] * (len(xy) - 2) + [MPath.CLOSEPOLY]
        return PathPatch(MPath(verts, codes), fc=color, ec="none")
    fig, ax = plt.subplots(figsize=(plate_w / 25, plate_h / 25), dpi=110)
    cmap = plt.get_cmap("bone")
    for geom, z in sorted(B.preview, key=lambda t: t[1]):
        for g in ([geom] if geom.geom_type == "Polygon" else getattr(geom, "geoms", [])):
            if g.geom_type == "Polygon":
                ax.add_patch(patch(g, cmap(min(1, 0.15 + z / 6))))
    ax.set_xlim(0, plate_w); ax.set_ylim(0, plate_h); ax.set_aspect("equal"); ax.axis("off")
    fig.savefig(OUT / f"{stem}_preview.png", bbox_inches="tight", facecolor="#111")
    plt.close(fig)
    return mesh, plate_w, plate_h, len(legend_rows)


def main():
    venue = json.loads((ROOT / "web" / "data" / "venue.json").read_text())
    stems = {"OUT": "around_venue", "L1": "level1", "L2": "level2", "L3": "level3", "L4": "level4"}
    for m in venue["maps"]:
        mesh, w, h, n = build_map(m, stems[m["id"]])
        print(f"{stems[m['id']]}: {w:.0f} x {h:.0f} mm, {len(mesh.faces)} faces, {n} keys, watertight parts ok={mesh.is_volume or 'concatenated'}")


if __name__ == "__main__":
    main()
