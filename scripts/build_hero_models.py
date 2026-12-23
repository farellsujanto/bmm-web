"""Builds the hero's 3D products: public/models/<id>.glb plus a baked <id>-ao.webp.

Needs Python 3.11 with `pip install bpy==4.5.18 pillow`. Build into a scratch folder, then
compress into public/models. For each product:

    python scripts/build_hero_models.py plc /tmp/models
    npx @gltf-transform/cli meshopt /tmp/models/plc.glb public/models/plc.glb
    cp /tmp/models/plc-ao.webp public/models/

Products: hmi, kamera, plc, sensor, silinder, tubing.
Blender axes: +Z is up and the front of every product faces -Y.
The GLB holds geometry and material *names*; the materials live in src/app/stage/materials.ts.
"""
import math
import os
import sys

import bpy  # must come before bmesh: it registers the module
import bmesh
from mathutils import Matrix, Vector

PRODUCT, OUT = sys.argv[1], os.path.abspath(sys.argv[2])
AO_SIZE = 1024
# Parts that light passes through must not shade the parts behind them.
SEE_THROUGH = {'amberGlass', 'lensFront', 'tubeClear'}

bpy.ops.wm.read_factory_settings(use_empty=True)
parts = []


# ---------------------------------------------------------------- toolkit

def material(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def add(bm, mat, keep=True, recalc=True):
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new('part')
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material(mat))
    ob = bpy.data.objects.new('part', mesh)
    bpy.context.collection.objects.link(ob)
    if keep:
        parts.append(ob)
    return ob


def rounded(w, h, r=0.0, seg=6):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    if r <= 0:
        return [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (r - w / 2, h / 2 - r, 90),
                       (r - w / 2, r - h / 2, 180), (w / 2 - r, r - h / 2, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def circle(r, n=24, turn=0.0):
    return [(r * math.cos(turn + math.tau * i / n), r * math.sin(turn + math.tau * i / n)) for i in range(n)]


def prism(outline, depth, at, axis, mat, bevel=0.0, seg=3, keep=True):
    """Extrudes a 2D outline, centred on `at`. axis y: outline is (x, z); x: (y, z); z: (x, y)."""
    place = {'x': lambda u, v, d: (d, u, v), 'y': lambda u, v, d: (u, d, v), 'z': lambda u, v, d: (u, v, d)}[axis]
    bm = bmesh.new()
    lo = [bm.verts.new(place(u, v, -depth / 2)) for u, v in outline]
    hi = [bm.verts.new(place(u, v, depth / 2)) for u, v in outline]
    n = len(outline)
    caps = [bm.faces.new(lo), bm.faces.new(hi)]
    for i in range(n):
        bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        edges = list({e for f in caps for e in f.edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=seg, profile=0.5, affect='EDGES')
    bmesh.ops.translate(bm, verts=bm.verts, vec=at)
    return add(bm, mat, keep)


def box(size, at, mat, r=0.03, axis='z', bevel=None, keep=True):
    """Box with corner radius `r` around `axis` and a softer edge on its two caps."""
    x, y, z = size
    w, h, d = {'x': (y, z, x), 'y': (x, z, y), 'z': (x, y, z)}[axis]
    return prism(rounded(w, h, r), d, at, axis, mat, min(r, 0.03) if bevel is None else bevel, keep=keep)


def aim(direction):
    return Vector((0, 0, 1)).rotation_difference(Vector(direction).normalized()).to_matrix().to_4x4()


def soften(profile, r=0.012, seg=2):
    """Rounds the corners of a lathe profile so every rim catches a highlight."""
    out = [profile[0]]
    for a, b, c in zip(profile, profile[1:], profile[2:]):
        a, b, c = Vector(a), Vector(b), Vector(c)
        ab, cb = a - b, c - b
        if ab.length < 1e-6 or cb.length < 1e-6 or ab.angle(cb) > math.radians(155):
            out.append(tuple(b))
            continue
        k = min(r, ab.length * 0.45, cb.length * 0.45)
        p, q = b + ab.normalized() * k, b + cb.normalized() * k
        for i in range(seg + 1):
            t = i / seg
            out.append(tuple(p * (1 - t) ** 2 + b * 2 * t * (1 - t) + q * t ** 2))
    return out + [profile[-1]]


def lathe(profile, at, direction, mat, n=64, r=0.012, flip=False):
    """Spins (radius, height) pairs around `direction`. Radius 0 closes the shape.

    Faces point outwards when the profile runs up the outside, in over the top and down the
    bore; `flip` is for profiles listed the other way.
    """
    bm = bmesh.new()
    rings = []
    for rad, h in soften(profile, r) if r else profile:
        if rad < 1e-6:
            rings.append([bm.verts.new((0, 0, h))])
        else:
            rings.append([bm.verts.new((rad * math.cos(math.tau * i / n), rad * math.sin(math.tau * i / n), h))
                          for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1 and len(b) == 1:
                break
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ aim(direction), verts=bm.verts)
    if flip:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return add(bm, mat, recalc=False)


def sweep(path, radius, mat, n=32):
    """Tube along a list of points."""
    path = [Vector(p) for p in path]
    bm = bmesh.new()
    side, last, rings = None, None, []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if side is None:
            side = t.orthogonal().normalized()
        else:
            side = (last.rotation_difference(t) @ side).normalized()
        last = t
        up = t.cross(side)
        rings.append([bm.verts.new(p + radius * (side * math.cos(math.tau * k / n) + up * math.sin(math.tau * k / n)))
                      for k in range(n)])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    return add(bm, mat)


def volume(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    v = bm.calc_volume()
    bm.free()
    return v


def subtract(ob, tool, **options):
    """One boolean pass. Returns False, leaving `ob` alone, when the solver garbles the part."""
    backup, before = ob.data.copy(), volume(ob)
    size = [max(v.co[i] for v in backup.vertices) - min(v.co[i] for v in backup.vertices) for i in range(3)]
    mod = ob.modifiers.new('cut', 'BOOLEAN')
    mod.operation, mod.solver, mod.object, mod.material_mode = 'DIFFERENCE', 'EXACT', tool, 'TRANSFER'
    for k, v in options.items():
        setattr(mod, k, v)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='cut')
    verts = ob.data.vertices
    ok = len(verts) and all(
        abs(max(v.co[i] for v in verts) - min(v.co[i] for v in verts) - size[i]) < 0.02 for i in range(3))
    if ok and before * 0.02 < volume(ob) < before:
        return True
    ob.data = backup
    return False


def cut(ob, cutters, edge=0.006):
    """Carves the cutters out of `ob`; hole walls take the cutter's material, rims get a fine bevel."""
    # The solver needs cutters that do not touch each other, so overlapping ones go in later passes
    passes = []
    for c in cutters:
        lo = [min(v.co[i] for v in c.data.vertices) - 1e-3 for i in range(3)]
        hi = [max(v.co[i] for v in c.data.vertices) + 1e-3 for i in range(3)]
        for group in passes:
            if all(any(hi[i] < l[i] or h[i] < lo[i] for i in range(3)) for _, l, h in group):
                group.append((c, lo, hi))
                break
        else:
            passes.append([(c, lo, hi)])
    for group in passes:
        tools = [c for c, _, _ in group]
        copies = [t.data.copy() for t in tools]
        select(tools)
        if len(tools) > 1:
            bpy.ops.object.join()
        tool = tools[0]
        if not (subtract(ob, tool) or subtract(ob, tool, use_hole_tolerant=True)):
            for mesh in copies:
                tool.data = mesh
                if not (subtract(ob, tool) or subtract(ob, tool, use_hole_tolerant=True)
                        or subtract(ob, tool, solver='FAST')):
                    print('SKIPPED CUT at', [round(x, 2) for x in mesh.vertices[0].co])
        bpy.data.objects.remove(tool)
    if edge:
        select([ob])
        mod = ob.modifiers.new('rim', 'BEVEL')
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = edge, 1, 'ANGLE', math.radians(50)
        bpy.ops.object.modifier_apply(modifier='rim')
    return ob


def slot(size, at, axis, mat='void', r=0.012):
    return box(size, at, mat, r=r, axis=axis, bevel=0, keep=False)


def bore(radius, depth, at, axis, mat='void', n=24):
    return prism(circle(radius, n), depth, at, axis, mat, keep=False)


def transform(start, matrix):
    for ob in parts[start:]:
        ob.data.transform(matrix)


def cap_screw(at, direction, r=0.1, h=0.12, mat='steel'):
    """Socket head screw with a real hex recess."""
    s = 0.5 * r
    lathe([(r, 0), (r, h), (s * 1.12, h), (s, h - 0.012)], at, direction, mat, 32, 0.014)
    at, m = Vector(at), aim(direction)
    ob = prism(circle(s * 1.02, 6), 0.004, (0, 0, h - 0.6 * h), 'z', 'void')
    ob.data.transform(Matrix.Translation(at) @ m)
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, h * 0.4)) for x, y in circle(s * 0.95, 6)]
    hi = [bm.verts.new((x, y, h - 0.01)) for x, y in circle(s * 1.02, 6)]
    for i in range(6):
        bm.faces.new((lo[i], lo[(i + 1) % 6], hi[(i + 1) % 6], hi[i]))
    ob = add(bm, mat)
    ob.data.flip_normals()
    ob.data.transform(Matrix.Translation(at) @ m)


def push_fitting(at, direction, r=0.15, mat='steel'):
    """Nickel push-in port: flange, neck and release collar around an open bore."""
    lathe([(r * .82, 0), (r * .82, r * .55), (r * 1.08, r * .6), (r * 1.08, r * .95), (r * .72, r * 1.0),
           (r * .6, r * .92), (r * .56, 0)], at, direction, mat, 48)
    lathe([(r * .57, r * .2), (0, r * .2)], at, direction, 'void', 32, 0)


# ---------------------------------------------------------------- products

def din_rail(length, at, height=0.7):
    h, t = height / 2, 0.035
    outline = [(-.13, h), (-.13, h - .05), (-.03, h - .05), (-.03, h - .16), (.13, h - .2), (.13, -h + .2),
               (-.03, -h + .16), (-.03, -h + .05), (-.13, -h + .05), (-.13, -h), (-.03 + t, -h),
               (-.03 + t, -h + .13), (.13 + t, -h + .17), (.13 + t, h - .17), (-.03 + t, h - .13), (-.03 + t, h)]
    rail = prism(outline, length, at, 'x', 'aluminium')
    x, y, z = at
    ends = [slot((.3, .6, .15), (x + s * (length / 2 - .3), y + .1, z), 'y', 'aluminium', .074) for s in (-1, 1)]
    cut(rail, ends, .008)


def plc():
    H, D = 2.6, 1.9
    front = -D / 2
    din_rail(5.2, (-.1, D / 2 - .02, .05))

    # CPU
    w, x = .78, -1.36
    cpu = box((w, D, H), (x, 0, 0), 'blackPlastic', .035, 'z')
    holes = []
    for col in range(3):
        for row in range(8):
            holes.append(slot((.15, .1 if row % 3 else .13, .3), (x - .23 + col * .23, .68 - row * .165, H / 2), 'z'))
    for col in range(3):
        holes.append(bore(.062, .3, (x - .23 + col * .23, -.7, H / 2), 'z'))
    for r_ in range(2):
        for c in range(3):
            holes.append(bore(.03, .06, (x - .17 + c * .085, front, .72 - r_ * .1), 'y'))
    holes.append(slot((.24, .34, 1.32), (x - .085, front, -.12), 'y', r=.05))
    holes.append(slot((.12, .16, .12), (x - .085, front, -.92), 'y'))
    holes.append(slot((.28, .3, .24), (x - .085, front, -1.13), 'y', r=.03))
    side = x - w / 2
    for i in range(4):
        for j in range(2):
            holes.append(slot((.16, .07, .1), (side, .62 + j * .14, .55 - i * .15), 'x'))
            holes.append(slot((.16, .07, .1), (side, .62 + j * .14, -.62 - i * .15), 'x'))
    for i in range(7):
        holes.append(slot((.12, .14, .028), (side, .36, -.72 - i * .06), 'x'))
    # Seams of the side cover
    for size, at in (((.03, .014, .75), (side, .5, .92)), ((.03, .3, .014), (side, .35, .55)),
                     ((.03, .014, 1.0), (side, .2, .05)), ((.03, .14, .014), (side, .27, -.45)),
                     ((.03, .014, .8), (side, .34, -.88))):
        holes.append(slot(size, at, 'x', 'blackPlastic', 0))
    cut(cpu, holes, .007)
    box((.2, .04, 1.27), (x - .085, front + .14, -.12), 'blackSatin', .03, 'y')
    lathe([(.085, 0), (.085, .1), (.06, .1), (.06, .02), (0, .02)], (x - .085, front + .14, -1.13), (0, -1, 0), 'blackSatin', 32)
    rim = box((.3, .03, 1.4), (x - .085, front - .006, -.12), 'blackSatin', .07, 'y', .012)
    cut(rim, [slot((.235, .2, 1.32), (x - .085, front, -.12), 'y', 'blackSatin', .05)], .005)
    for i in range(10):
        box((.03, .12, .03), (x - .085, front + .1, .4 - i * .115), 'gold', .006, 'y')
    for r_ in range(2):
        for c in range(3):
            lathe([(.024, 0), (.022, .012), (0, .02)], (x - .17 + c * .085, front + .022, .72 - r_ * .1), (0, -1, 0),
                  'ledGreen' if (r_, c) in ((0, 0), (0, 1), (1, 0)) else 'blackSatin', 16, 0)

    # Interface module, black
    w2, x2 = .42, -.75
    com = box((w2, D - .03, H), (x2, .015, 0), 'blackPlastic', .03, 'z')
    holes = [slot((.12, .11, .3), (x2 - .1 + c * .2, .68 - r_ * .17, H / 2), 'z') for c in range(2) for r_ in range(8)]
    holes += [bore(.06, .3, (x2 - .1 + c * .2, -.7, H / 2), 'z') for c in range(2)]
    holes += [slot((.1, .2, .13), (x2 - .09 + c * .18, front, -.9), 'y') for c in range(2)]
    holes += [slot((.3, .16, .1), (x2, front, -1.1), 'y'), slot((w2 + .1, .05, .014), (x2, front, -.78), 'y', 'blackPlastic', 0)]
    cut(com, holes, .007)

    # I/O modules
    for m in range(3):
        w3, x3 = .58, -.2 + m * .66
        box((w3 + .02, D - .12, H - .04), (x3, .09, -.0), 'blackPlastic', .02, 'z')
        shell = box((w3, D - .4, H + .03), (x3, .06, .012), 'whitePlastic', .035, 'z')
        holes = [slot((.19, .055, .2), (x3 - .13 + c * .26, .66 - r_ * .125, H / 2 + .02), 'z')
                 for c in range(2) for r_ in range(8)]
        holes += [bore(.022, .16, (x3 - .18 + c * .12, -.36, H / 2 + .02), 'z', n=12) for c in range(4)]
        cut(shell, holes, .006)
        # Front cover, with a grid of wire entries
        cover = box((w3, .2, 2.2), (x3, front + .1, .215), 'whitePlastic', .035, 'y')
        holes = []
        for r_ in range(9):
            for c in (-1, 1):
                holes.append(slot((.085, .3, .1), (x3 + c * .185, front, .37 - r_ * .145), 'y', r=.014))
            tall = r_ % 2 == 1
            holes.append(slot((.075, .3, .13 if tall else .085), (x3, front, .37 - r_ * .145), 'y', r=.014))
        holes.append(slot((w3 - .07, .012, .011), (x3, front, 1.2), 'y', 'whitePlastic', 0))
        cut(cover, holes, .008)
        box((w3 - .012, .02, .045), (x3, front - .004, .555), 'orange', .004, 'y')
        # Wire clamps on top and at the foot
        clamp = box((w3 - .06, .42, .1), (x3, -.66, H / 2 + .006), 'blackPlastic', .02, 'z')
        cut(clamp, [bore(.056, .2, (x3 - .17 + c * .17, -.57 - r_ * .16, H / 2 + .04), 'z') for c in range(3) for r_ in range(2)], .006)
        for c in (-1, 1):
            foot = box((w3 / 2 - .015, .24, .4), (x3 + c * w3 / 4, front + .11, -1.1), 'blackPlastic', .02, 'y')
            cut(foot, [slot((.13, .3, .1), (x3 + c * w3 / 4, front, -1.0), 'y'),
                       slot((.17, .2, .09), (x3 + c * w3 / 4, front, -1.18), 'y')], .008)


def kamera():
    plate = box((2.2, .22, 2.2), (0, 0, 0), 'blackSatin', .2, 'y', .035)
    corners = [(sx * .9, sz * .9) for sx in (-1, 1) for sz in (-1, 1)]
    holes = [bore(.125, .2, (x, -.11, z), 'y', 'blackSatin', 40) for x, z in corners]
    holes.append(slot((.1, .1, .1), (.9, -.11, .62), 'y', 'blackSatin', .015))
    cut(plate, holes, .012)
    for x, z in corners:
        cap_screw((x, -.015, z), (0, -1, 0), .1, .085, 'blackSatin')
    box((.07, .04, .07), (.9, -.08, .62), 'led', .012, 'y')

    shell = box((2.16, 1.72, 2.16), (0, .97, 0), 'whitePlastic', .17, 'y', .012)
    holes = []
    for s in (-1, 1):
        for i in range(3):
            holes.append(slot((.2, .95, .05), (s * 1.08, 1.02, .62 - i * .16), 'x', r=.024))
        holes.append(slot((.2, .95, .035), (s * 1.08, 1.02, -.68), 'x', r=.016))
    holes += [slot((.12, .075, .2), (-.75 + i * .15, 1.3, 1.08), 'z') for i in range(11)]
    cut(shell, holes, .01)
    back = box((2.2, .2, 2.2), (0, 1.93, 0), 'blackSatin', .2, 'y', .035)
    cut(back, [slot((.2, .1, .2), (s * 1.1, 1.93, z), 'x', 'blackSatin', .03) for s in (-1, 1) for z in (-.62, .62)], .01)
    for s in (-1, 1):
        for z in (-.62, .62):
            cap_screw((s * 1.0, 1.93, z), (s, 0, 0), .045, .05, 'blackSatin')
    for x, r in ((-.45, .24), (.45, .2)):
        lathe([(r * 1.2, 0), (r * 1.2, .06), (r, .08), (r, .3), (r * .8, .3), (r * .8, .06), (0, .06)], (x, 2.02, -.3), (0, 1, 0), 'steel', 48)

    # Lens: heights run forward from the plate
    L = dict(at=(0, -.1, 0), direction=(0, -1, 0), n=96)
    lathe([(1.0, 0), (1.0, .1), (.97, .13), (.97, .3), (.94, .31)], mat='blackSatin', **L)
    lathe([(.94, .31), (.985, .315), (.985, .35), (.94, .355)], mat='orange', r=.006, **L)
    lathe([(.94, .355), (.975, .36), (.975, .44), (.93, .45), (.93, .82), (.965, .83), (.965, .9), (.9, .92),
           (.9, 1.32), (.93, 1.34), (.93, 1.4), (1.0, 1.44), (1.0, 1.72), (.975, 1.755), (.93, 1.755), (.92, 1.7),
           (.86, 1.68), (.85, 1.55), (.81, 1.54), (.8, 1.42), (.76, 1.41), (.75, 1.3), (.71, 1.29), (.7, 1.2),
           (.62, 1.19)], mat='blackSatin', **L)
    start = len(parts)
    ribs = 46
    for i in range(ribs):
        n0 = len(parts)
        box((.085, .33, .05), (0, 0, .945), 'blackRubber', .012, 'y', .012)
        transform(n0, Matrix.Rotation(math.tau * i / ribs, 4, 'Y'))
    transform(start, Matrix.Translation((0, -.1 - .635, 0)))
    # Glass stack, front to back
    def dome(r, h, bulge, mat, n=96):
        prof = [(r * math.sin(a), h + bulge * (math.cos(a) - 0)) for a in [math.pi / 2 * i / 14 for i in range(14, -1, -1)]]
        lathe(prof, (0, -.1, 0), (0, -1, 0), mat, n, 0)
    dome(.7, 1.12, .17, 'lensFront')
    lathe([(.7, 1.12), (.64, .98), (.6, .97), (.56, .84), (.5, .83), (.46, .72), (.42, .71), (.4, .62)], mat='blackSatin', **L)
    dome(.5, .8, .1, 'lensMid')
    lathe([(.4, .9), (.36, .915), (.35, .89), (.3, .905)], mat='blackSatin', **L)
    dome(.27, .885, .05, 'lensInner')
    lathe([(.13, .925), (.115, .945), (.1, .935), (0, .935)], mat='void', **L)


def hmi():
    W, H = 3.3, 2.72
    face = box((W, .2, H), (0, -.12, 0), 'blackPlastic', .15, 'y', .05)
    cut(face, [slot((2.68, .12, 2.1), (0, -.22, 0), 'y', 'blackSatin', .07)], .022)
    screen(2.6, 2.02, (0, -.17, 0))
    box((W - .005, .045, H - .005), (0, .0, 0), 'orange', .15, 'y', .008)
    box((W, .13, H), (0, .09, 0), 'blackPlastic', .15, 'y', .035)
    w, h = 2.86, 2.36
    shell = box((w, .42, h), (0, .36, 0), 'whitePlastic', .1, 'y', .03)
    holes = []
    for s in (-1, 1):
        for z in (.52, -.52):
            holes += [slot((.2, .2, .03), (s * w / 2, .37, z + (i - 3) * .062), 'x', r=.012) for i in range(7)]
        holes += [slot((.03, .5, .012), (s * w / 2, .4, z), 'x', 'whitePlastic', 0) for z in (.86, -.86)]
        holes += [slot((.05, .16, .36), (s * w / 2, .4, 0), 'x', 'blackSatin', .02)]
    holes += [slot((.03, .2, .2), (-1.0 + i * .062, .37, h / 2), 'z', r=.012) for i in range(33)]
    cut(shell, holes, .007)
    box((2.4, .24, 2.0), (0, .66, 0), 'whitePlastic', .1, 'y', .04)
    for x in (-.7, -.25, .2):
        box((.34, .1, .2), (x, .58, -1.05), 'steel', .02, 'z')
    for s in (-1, 1):
        box((.05, .16, 1.1), (s * (w / 2 + .012), .2, 0), 'blackPlastic', .02, 'x')


def screen(w, h, at):
    bm = bmesh.new()
    x, y, z = at
    quad = [bm.verts.new((x + u * w / 2, y, z + v * h / 2)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    face = bm.faces.new(quad)
    uv = bm.loops.layers.uv.new('UVMap')
    for loop, c in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = c
    mesh = bpy.data.meshes.new('screen')
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material('screen'))
    ob = bpy.data.objects.new('screen', mesh)
    ob['own_uv'] = True
    bpy.context.collection.objects.link(ob)
    parts.append(ob)


def silinder():
    # Extruded barrel with sensor grooves
    L, S = 3.1, 1.24
    barrel = prism(rounded(S, S, .1), L, (0, 0, 0), 'x', 'aluminium')
    holes = []
    for z in (.24, -.3):
        holes.append(slot((L + 1, .2, .1), (0, -S / 2, z), 'x', 'aluminium', .03))
        holes.append(slot((L + 1, .2, .1), (0, S / 2, z), 'x', 'aluminium', .03))
        holes.append(slot((L + 1, .06, .19), (0, -S / 2, z), 'x', 'aluminium', .02))
    holes.append(slot((L + 1, .035, .3), (0, -S / 2, -.03), 'x', 'aluminium', .01))
    cut(barrel, holes, .014)
    for s in (-1, 1):
        x = s * (L / 2 + .2)
        cap = box((.44, 1.42, 1.42), (x, 0, 0), 'blackSatin', .13, 'x', .04)
        holes = [slot((.06, .5, .46), (x + s * .22, y, 0), 'x', 'blackSatin', .05) for y in (-.56, .56)]
        holes += [bore(.05, .3, (x - .06, y, .71), 'z') for y in (-.5, .5)]
        cut(cap, holes, .014)
        for y in (-.52, .52):
            for z in (-.52, .52):
                cap_screw((x + s * .215, y, z), (s, 0, 0), .135, .17)
    end = L / 2 + .42
    lathe([(.42, 0), (.42, .05), (.33, .07), (.33, .15), (.26, .17), (.25, .1), (.17, .1)], (end, 0, 0), (1, 0, 0), 'blackSatin', 64, .016)
    lathe([(.165, 0), (.165, .5), (.145, .53), (.07, .53), (.06, .51), (.06, .35), (0, .35)], (end, 0, 0), (1, 0, 0), 'steel', 64)

    # Solenoid valve
    base = S / 2
    box((2.1, .84, .1), (-.02, 0, base + .05), 'blackSatin', .03, 'z', .012)
    top = base + .1
    body = box((.76, .84, 1.12), (-.72, 0, top + .56), 'blackPlastic', .03, 'z', .02)
    cut(body, [slot((1, 1, .014), (-.72 - .3, -.6, top + z), 'z', 'blackPlastic', 0) for z in (.32, .62, .9)], .008)
    box((.06, .85, 1.13), (-.31, 0, top + .565), 'orange', .02, 'z', .01)
    slim = box((.34, .84, 1.06), (-.11, 0, top + .53), 'blackPlastic', .025, 'z', .02)
    cut(slim, [bore(.05, .2, (-.11, .2, top + 1.06), 'z'), slot((.12, .08, .1), (-.11, -.2, top + 1.06), 'z')], .008)
    block = box((.98, .9, 1.16), (.56, 0, top + .58), 'whitePlastic', .025, 'z', .018)
    holes = [bore(.072, .5, (x, -.45, top + .26), 'y', 'steelDark', 32) for x in (.34, .8)]
    holes += [slot((.03, .05, .1), (.12, -.45, top + z), 'y') for z in (.34, .5)] + [slot((.02, .04, .07), (.36, -.45, top + 1.0), 'y')]
    holes += [bore(.06, .3, (.86, y, top + 1.16), 'z', 'steelDark') for y in (-.22, .22)]
    holes += [bore(.09, .2, (1.05, -.18, top + .42), 'x', 'steelDark')]
    holes += [slot((1.1, .03, .01), (.56, -.45, top + .16), 'y', 'whitePlastic', 0)]
    cut(block, holes, .01)
    for x in (.34, .8):
        lathe([(.07, 0)] + [p for i in range(6) for p in ((.058, .02 + i * .03), (.07, .035 + i * .03))], (x, -.25, top + .26), (0, -1, 0), 'steelDark', 24, 0, flip=True)
    push_fitting((-.92, 0, top + 1.11), (0, 0, 1), .19)
    push_fitting((-.52, 0, top + 1.11), (0, 0, 1), .17)
    push_fitting((.52, -.12, top + 1.15), (0, 0, 1), .17)
    prism(circle(.17, 6), .1, (.24, .1, top + 1.2), 'z', 'steel', .02)

    def elbow(x0, s, z1):
        """Leaves the valve sideways, turns down into the end cap's port."""
        z0 = top + .68
        lathe([(.17, 0), (.17, .05), (.15, .06), (.15, .1), (.17, .11), (.17, .16)], (x0, 0, z0), (s, 0, 0), 'steel', 48)
        lathe([(.12, .1), (.185, .15), (.185, .34), (.16, .36), (.16, .42)], (x0, 0, z0), (s, 0, 0), 'blackSatin', 48, .02)
        cx, r = x0 + s * .4, .2
        arc = [(cx, 0, z0)] + [(cx + s * r * math.sin(a), 0, z0 - r + r * math.cos(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]]
        sweep(arc + [(cx + s * r, 0, z0 - r - .1)], .16, 'blackSatin', 48)
        px, pz = cx + s * r, z0 - r
        lathe([(.16, 0), (.185, .02), (.185, .24), (.15, .26)], (px, 0, pz), (0, 0, -1), 'blackSatin', 48, .02)
        low = pz - .24
        prism(circle(.17, 6), .09, (px, 0, low - .05), 'z', 'steel', .015)
        lathe([(.12, 0), (.12, .14), (.19, .15), (.19, .25), (.16, .27), (.16, .31), (.19, .32), (.19, .4), (.1, .42)], (px, 0, low), (0, 0, -1), 'steel', 48)
        lathe([(.29, 0), (.29, low - .36 - z1), (.26, low - .33 - z1), (.17, low - .33 - z1)], (px, 0, z1), (0, 0, 1), 'blackSatin', 48, .02)
    elbow(1.05, 1, S / 2 + .02)
    elbow(-1.1, -1, S / 2 + .02)


def sensor():
    # Amplifier on a DIN clip
    n0 = len(parts)
    body = box((1.78, .5, .62), (.16, 0, 0), 'whitePlastic', .05, 'x', .02)
    holes = [slot((.09, .1, .1), (-.35 + i * .14, 0, .31), 'z', r=.01) for i in range(8)]
    holes += [slot((.03, .07, .06), (x, 0, .31), 'z', r=.008) for x in (-.55, .82)]
    holes += [slot((.12, .16, .11), (.88, -.25, z), 'y', r=.012) for z in (.1, -.1)]
    holes += [slot((1.0, .02, .012), (.1, -.25, -.17), 'y', 'whitePlastic', 0), slot((.05, .02, .06), (-.38, -.25, -.145), 'y', 'whitePlastic', 0),
              slot((1.5, .015, .01), (.2, -.25, .2), 'y', 'whitePlastic', 0)]
    cut(body, holes, .008)
    box((.05, .51, .63), (-.75, 0, 0), 'orange', .05, 'x', .01)
    head = box((.42, .5, .5), (-.985, 0, -.06), 'whitePlastic', .045, 'x', .03)
    cut(head, [slot((.1, .26, .34), (-1.19, 0, -.03), 'x', 'blackSatin', .03), slot((.1, .12, .06), (-.93, -.25, -.22), 'y', r=.01)], .008)
    box((.43, .505, .05), (-.985, 0, .215), 'orange', .045, 'z', .008)
    box((.42, .5, .07), (-.985, 0, .275), 'whitePlastic', .05, 'z', .03)
    box((.012, .24, .32), (-1.175, 0, -.03), 'amberGlass', .02, 'x', .004)
    lathe([(.08, 0), (.08, .03), (.05, .035), (0, .02)], (-1.135, 0, -.06), (-1, 0, 0), 'orange', 32)
    clip = box((.26, .54, .68), (1.17, 0, .0), 'blackPlastic', .03, 'x', .02)
    cut(clip, [slot((.1, .2, .12), (1.17, -.27, z), 'y') for z in (-.2, .05, .22)], .008)
    din_rail(.9, (0, 0, 0), .5)
    parts[-1].data.transform(Matrix.Translation((1.42, .0, 0)) @ Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Scale(.75, 4))
    transform(n0, Matrix.Translation((.05, .1, 1.2)) @ Matrix.Rotation(math.radians(-13), 4, 'Y') @ Matrix.Rotation(math.radians(28), 4, 'Z'))

    # Square photoelectric sensor, window towards -X
    n0 = len(parts)
    front = box((.5, .72, 1.42), (-.26, 0, 0), 'blackSatin', .07, 'x', .04)
    cut(front, [slot((.16, .56, 1.2), (-.51, 0, 0), 'x', 'blackSatin', .05)], .012)
    box((.02, .55, 1.19), (-.485, 0, 0), 'amberGlass', .045, 'x', .006)
    for z, w, h in ((.22, .4, .56), (-.36, .36, .34)):
        for k in range(3):
            f = 1 - k * .24
            ring = box((.03, w * f, h * f), (-.44 + k * .008, 0, z), 'blackSatin', .03, 'x', .006)
            cut(ring, [slot((.1, w * f - .04, h * f - .04), (-.44, 0, z), 'x', 'blackSatin', .02)], .003)
        lathe([(.09, 0), (.07, .03), (0, .045)], (-.44, 0, z), (-1, 0, 0), 'orange', 32, 0)
    box((.035, .725, 1.425), (0.005, 0, 0), 'orange', .07, 'x', .008)
    rear = box((.5, .72, 1.42), (.27, 0, 0), 'whitePlastic', .07, 'x', .035)
    cut(rear, [bore(.085, 2, (.38, 0, z), 'y', 'whitePlastic', 40) for z in (.52, -.52)]
        + [slot((.07, .2, .34), (.34, -.36, 0), 'y', r=.03)], .014)
    lathe([(.24, 0), (.24, .06), (.2, .08), (.2, .16)], (.5, 0, .25), (1, 0, 0), 'blackSatin', 48)
    lathe([(.17, 0), (.17, .1), (.14, .12), (.14, .3), (.17, .32), (.17, .38)] + [p for i in range(7) for p in ((.13, .4 + i * .045), (.15, .42 + i * .045))] + [(0, .72)],
          (.62, 0, .3), (0, 0, -1), 'blackSatin', 40, .006)
    transform(n0, Matrix.Translation((.62, 0, -.05)) @ Matrix.Rotation(math.radians(40), 4, 'Z'))

    # Threaded barrel sensor
    n0 = len(parts)
    A = dict(at=(0, 0, 0), direction=(0, 0, 1))
    lathe([(.36, .22), (.385, .24), (.385, .72), (.36, .76), (.34, .76), (.335, .745)], mat='whitePlastic', n=96, r=.02, **A)
    face = lathe([(0, .7), (.337, .7), (.337, .745), (0, .745)], mat='blackSatin', n=96, r=0, **A)
    cut(face, [slot((.36, .36, .06), (0, 0, .745), 'z', 'blackSatin', .02)], .008)
    box((.35, .35, .012), (0, 0, .735), 'amberGlass', .02, 'z', .003)
    lathe([(.12, .71), (.1, .725), (0, .732)], mat='orange', n=40, r=0, **A)
    lathe([(.33, 0), (.33, .24)], mat='orange', n=64, r=0, **A)
    lathe([(.36, .0), (.395, .015), (.395, .2), (.36, .215)], mat='amberGlass', n=96, **A)
    for i in range(10):
        n1 = len(parts)
        box((.012, .02, .18), (.375, 0, .11), 'blackSatin', .003, 'z')
        transform(n1, Matrix.Rotation(math.tau * i / 10, 4, 'Z'))
    lathe([(.36, .005), (.36, -.03)] + [p for i in range(5) for p in ((.325, -.045 - i * .045), (.36, -.065 - i * .045))] + [(.33, -.27)], mat='whitePlastic', n=96, r=.004, flip=True, **A)
    prism(circle(.47, 6), .2, (0, 0, -.36), 'z', 'whitePlastic', .035)
    collar = lathe([(0, -.46), (.36, -.46), (.36, -.78), (.3, -.86), (0, -.86)], mat='whitePlastic', n=96, r=.02, flip=True, **A)
    cut(collar, [slot((.12, .06, .12), (0, -.36, -.62), 'y', 'steelDark', .01)], .006)
    lathe([(.26, -.85), (.26, -.95)] + [p for i in range(9) for p in ((.215, -.97 - i * .045), (.25, -.99 - i * .045))] + [(.2, -1.39), (0, -1.39)], mat='blackSatin', n=64, r=.004, flip=True, **A)
    transform(n0, Matrix.Translation((-.62, -.25, -.55)) @ Matrix.Rotation(math.radians(-14), 4, 'Y') @ Matrix.Rotation(math.radians(24), 4, 'X') @ Matrix.Rotation(math.radians(-22), 4, 'Z'))


def tubing():
    for k, mat in enumerate(('tubeClear', 'tubeWhite', 'tubeBlack', 'tubeOrange')):
        r = .185
        # An arc that bows away from the viewer, each tube nested in front of the last
        s = 1 - k * .06
        a = Vector((-1.12 * s - .1 + k * .02, -.3, -.28))
        c = Vector((-.1 + k * .1, .62, .3))
        b = Vector((1.12 * s + .1 + k * .02, -.18, .3))
        off = Vector((0, -.34 * k, -.46 * k + .7))
        a, b, c = a + off, b + off, c + off
        pts = [a * (1 - t) ** 2 + c * 2 * t * (1 - t) + b * t ** 2 for t in [i / 32 for i in range(33)]]
        sweep(pts, r, mat)
        if mat == 'tubeClear':
            sweep(pts, r * .66, 'tubeCore', 24)
        if mat == 'tubeWhite':
            up = [p + Vector((0, -.6, .8)).normalized() * (r - .004) for p in pts]
            sweep(up, .013, 'orange', 8)
        for end, d in ((a, (a - c).normalized()), (b, (b - c).normalized())):
            at = end - d * .06
            lathe([(r + .005, 0), (r + .05, .0), (r + .05, .2), (r + .03, .21)], at, d, 'steel', 48)
            lathe([(r + .03, .19), (r + .09, .21), (r + .09, .42), (r + .075, .43), (r + .075, .66), (r + .05, .69), (r, .69)], at, d, 'whitePlastic', 48, .02)
            lathe([(r - .02, .66), (r - .02, .73), (r + .065, .75), (r + .065, .84), (r + .04, .86), (r - .04, .86), (r - .06, .83), (r - .06, .5)], at, d, 'blackSatin', 48, .016)
            lathe([(r - .055, .55), (0, .55)], at, d, 'void', 48, 0)


# ---------------------------------------------------------------- finish, bake, export

def select(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def cube_uv(ob):
    """World-scale box projection, so surface grain has one density everywhere."""
    mesh = ob.data
    uv = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        n = [abs(v) for v in poly.normal]
        # u follows X where it can: brushed metal streaks run along it
        u, v = ((1, 2) if n[0] == max(n) else (0, 2) if n[1] == max(n) else (0, 1))
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv = (co[u], co[v])


def finish(obs, name):
    for ob in obs:
        select([ob])
        if not ob.get('own_uv'):
            cube_uv(ob)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
        mod = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp, mod.weight = True, 100
        bpy.ops.object.modifier_apply(modifier=mod.name)
    select(obs)
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


def bake(ob, path):
    from PIL import Image
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'OPTIX'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'OPTIX'
        scene.cycles.device = 'GPU'
    except TypeError:
        pass
    scene.cycles.samples = 96
    scene.world = bpy.data.worlds.new('world')
    scene.world.light_settings.distance = 0.9
    image = bpy.data.images.new('ao', AO_SIZE, AO_SIZE, float_buffer=False)
    image.colorspace_settings.name = 'Non-Color'
    for slot_ in ob.material_slots:
        mat = slot_.material
        mat.use_nodes = True
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        mat.node_tree.nodes.active = node
    select([ob])
    ob.data.uv_layers['AO'].active = True
    bpy.ops.object.bake(type='AO', margin=6)
    png = path.replace('.webp', '.png')
    image.filepath_raw, image.file_format = png, 'PNG'
    image.save()
    Image.open(png).convert('L').save(path, quality=80, method=6)
    os.remove(png)


globals()[PRODUCT]()
see = [p for p in parts if p.data.materials[0].name in SEE_THROUGH]
solid = finish([p for p in parts if p not in see], PRODUCT)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
solid.data.uv_layers.active = solid.data.uv_layers.new(name='AO')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0025, area_weight=0.3)
bpy.ops.object.mode_set(mode='OBJECT')
glass = finish(see, PRODUCT + '-glass') if see else None
if glass:
    glass.hide_render = True
bake(solid, os.path.join(OUT, f'{PRODUCT}-ao.webp'))

# Centre on the origin so products turn about their middle
bounds = [ob.matrix_world @ Vector(c) for ob in ([solid, glass] if glass else [solid]) for c in ob.bound_box]
mid = Vector([(min(v[i] for v in bounds) + max(v[i] for v in bounds)) / 2 for i in range(3)])
for ob in filter(None, (solid, glass)):
    ob.data.transform(Matrix.Translation(-mid))
select([o for o in (solid, glass) if o])
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{PRODUCT}.glb'), use_selection=True, export_apply=False,
                          export_materials='EXPORT', export_image_format='NONE', export_yup=True)
print('DONE', PRODUCT, 'tris', sum(len(p.vertices) - 2 for p in solid.data.polygons),
      'size', [round(max(v[i] for v in bounds) - min(v[i] for v in bounds), 2) for i in range(3)])
