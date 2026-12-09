# Génère 4 créatures voxel (.glb) avec Blender.
# Lancer : blender -b --factory-startup -P voxmon.py -- <dossier_sortie> [apercu.png]
# Repère Blender : avant = -Y, haut = +Z (devient +Z / +Y dans three.js)
import bpy, sys, math, random, os

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
APERCU = args[1] if len(args) > 1 else None


def hexc(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def lineaire(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


class Vox:
    def __init__(self):
        self.v = {}

    # Ellipsoïde "carré" (superellipse puissance 3) => silhouette en terrasses
    def blob(self, c, r, col, p=3, miroir=False):
        for cx in ([c[0], -c[0]] if miroir else [c[0]]):
            for i in range(math.floor(cx - r[0]), math.ceil(cx + r[0]) + 1):
                for j in range(math.floor(c[1] - r[1]), math.ceil(c[1] + r[1]) + 1):
                    for k in range(math.floor(c[2] - r[2]), math.ceil(c[2] + r[2]) + 1):
                        d = (abs((i - cx) / r[0]) ** p + abs((j - c[1]) / r[1]) ** p
                             + abs((k - c[2]) / r[2]) ** p)
                        if d <= 1:
                            self.v[(i, j, k)] = col

    def recolor(self, test, col):
        for key in self.v:
            if test(*key):
                self.v[key] = col

    # Peint le voxel le plus en avant (-Y) de la colonne (x, z)
    def peindre(self, x, z, col, prof=2):
        ys = [j for (i, j, k) in self.v if i == x and k == z]
        if ys:
            for d in range(prof):
                if (x, min(ys) + d, z) in self.v:
                    self.v[(x, min(ys) + d, z)] = col

    def rect(self, x0, x1, z0, z1, col, miroir=False):
        for x in range(x0, x1 + 1):
            for z in range(z0, z1 + 1):
                self.peindre(x, z, col)
                if miroir:
                    self.peindre(-x, z, col)

    # Œil pixel-art : noir + reflet blanc 2x2 en haut à gauche (vu de face, +x = droite)
    def yeux(self, x0, x1, z0, z1):
        for s in (1, -1):
            a, b = sorted((s * x0, s * x1))
            self.rect(a, b, z0, z1, '#1d1b2e')
            self.rect(a, a + 1, z1 - 1, z1, '#ffffff')


# ---------- Les 4 créatures ----------
def pyrolis():  # renardeau de feu
    v = Vox()
    O, D, C = '#f27b2c', '#b8481a', '#ffe2b0'
    v.blob((3, -1, 2), (2, 2, 2.5), D, miroir=True)
    # queue sur le côté pour qu'on voie la flamme de face
    v.blob((3, 6, 5), (2, 3, 2), O)
    v.blob((6, 8, 8), (3, 3, 3.5), O)
    v.blob((8, 9, 12), (3.5, 3, 4), O)
    v.blob((8, 9, 16), (2.5, 2.2, 3), '#ffc93a', p=2)
    v.blob((8, 9, 19.5), (1.4, 1.4, 2), '#fff1a0', p=2)
    v.recolor(lambda i, j, k: i >= 6 and j >= 6 and k >= 14, '#ffc93a')
    v.blob((0, 1, 8), (5, 5, 5.5), O)
    v.recolor(lambda i, j, k: j <= -2 and abs(i) <= 3 and 4 <= k <= 11, C)
    v.blob((0, 0, 18), (8, 6.5, 6.5), O)
    v.blob((5, 1, 26), (2.2, 1.5, 4.5), O, p=2, miroir=True)
    v.recolor(lambda i, j, k: k >= 29, D)
    v.rect(5, 5, 25, 27, '#ff9aa8', miroir=True)
    v.blob((0, -6, 15.5), (3.5, 2, 2), C)
    v.yeux(3, 5, 18, 21)
    v.rect(6, 7, 16, 16, '#ff8a9a', miroir=True)
    v.rect(0, 0, 17, 17, '#3a1a1a')
    v.rect(1, 1, 14, 14, '#5a1e1e', miroir=True)
    v.rect(0, 0, 15, 15, '#5a1e1e')
    return v


def feuillot():  # grenouille plante
    v = Vox()
    G, D = '#6fcf5a', '#3f9a4a'
    v.blob((5, 2, 2.5), (3, 3.5, 2.5), D, miroir=True)
    v.blob((3, -5, 1.5), (1.8, 2, 1.5), D, miroir=True)
    v.blob((0, 0, 8), (8, 7, 7), G)
    v.blob((0, -1, 14), (8.5, 6.5, 5.5), G)
    v.blob((4, -2, 19), (3.2, 3, 3), G, miroir=True)
    v.recolor(lambda i, j, k: j <= -4 and abs(i) <= 5 and 3 <= k <= 10, '#f4f0a0')
    taches = [(-4, 5, 12), (3, 6, 8), (5, 4, 15), (-2, 6, 5)]
    v.recolor(lambda i, j, k: any((i - a) ** 2 + (j - b) ** 2 + (k - c) ** 2 < 5 for a, b, c in taches), '#4aa84a')
    v.blob((0, 1, 21), (0.8, 0.8, 3), '#3d7a2f', p=2)
    v.blob((2.5, 1, 24), (3, 1.2, 1.5), '#8ee06a', p=2)
    v.blob((-2.5, 1, 24), (3, 1.2, 1.5), '#8ee06a', p=2)
    v.yeux(3, 5, 18, 20)
    v.rect(-3, 3, 12, 12, '#2d5a2a')
    v.rect(4, 4, 13, 13, '#2d5a2a', miroir=True)
    v.rect(-1, 1, 11, 11, '#ff7a8a')
    v.rect(6, 7, 14, 14, '#ff8a9a', miroir=True)
    return v


def aquali():  # axolotl d'eau
    v = Vox()
    B, D = '#58aef0', '#2f78c4'
    v.blob((0, 8, 3), (2.5, 5, 2.5), B)
    v.recolor(lambda i, j, k: j >= 8 and k >= 5, '#9fd8ff')
    v.blob((3.5, -1, 2), (2, 2.5, 2), D, miroir=True)
    v.blob((0, 1, 8), (5.5, 5, 5.5), B)
    v.recolor(lambda i, j, k: j <= -2 and abs(i) <= 3 and 4 <= k <= 12, '#d8f2ff')
    v.blob((0, 0, 18), (8.5, 6.5, 6), B)
    for z in (22, 19, 16):
        v.blob((9.5 if z == 19 else 9, 1, z), (2, 1, 1.2), '#ff7fb0', p=2, miroir=True)
    v.yeux(4, 6, 17, 20)
    v.rect(-2, 2, 14, 14, '#2a2240')
    v.rect(3, 3, 15, 15, '#2a2240', miroir=True)
    v.rect(-1, 1, 13, 13, '#ff7a9a')
    v.rect(7, 8, 15, 15, '#ff8ab0', miroir=True)
    for x, z in [(0, 22), (-1, 21), (0, 21), (1, 21), (0, 20)]:
        v.peindre(x, z, '#9fd8ff')
    return v


def voltichou():  # poussin électrique
    v = Vox()
    Y, O = '#ffd93a', '#ff9a2a'
    v.blob((2.5, -2, 0.8), (1.5, 2.5, 0.8), O, miroir=True)
    v.blob((0, 0, 11), (9, 8, 9.5), Y)
    v.recolor(lambda i, j, k: j <= -5 and abs(i) <= 5 and 3 <= k <= 9, '#fff1a8')
    v.blob((9, 1, 10), (1.5, 4, 4), '#e8b820', p=2, miroir=True)
    v.recolor(lambda i, j, k: k <= 7 and abs(i) >= 9, '#2b2b36')
    eclair = [(0, 20), (0, 21), (1, 21), (1, 22), (2, 22), (2, 23), (1, 23), (0, 23), (0, 24),
              (-1, 24), (-1, 25), (0, 25), (1, 25), (1, 26), (2, 26), (2, 27), (3, 27), (3, 28)]
    for i, k in eclair:
        for j in (-1, 0, 1):
            v.v[(i, j, k)] = v.v[(i - 1, j, k)] = '#fff3a0' if k >= 27 else '#ffc400'
    v.blob((0, -8.5, 12), (1.5, 1.5, 1), O, p=2)
    v.yeux(3, 5, 13, 16)
    v.rect(6, 7, 10, 11, '#55d6ff', miroir=True)
    return v


# ---------- Voxels -> maillage coloré ----------
# Pour chaque normale : 2 axes tangents (u, v) avec u x v = normale (faces bien orientées)
FACES = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
         ((0, 1, 0), (0, 0, 1), (1, 0, 0)), ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
         ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (0, 1, 0), (1, 0, 0))]


def construire(nom, vox):
    rng = random.Random(nom)
    keys = vox.v.keys()
    zmin, zmax = min(k[2] for k in keys), max(k[2] for k in keys)
    ymid = (min(k[1] for k in keys) + max(k[1] for k in keys)) / 2
    s = 1 / (zmax - zmin + 1)  # 1 unité de haut, pieds à 0

    sommets, index, faces, couleurs = [], {}, [], []

    def sommet(p):
        if p not in index:
            index[p] = len(sommets)
            sommets.append(((p[0] / 2) * s, (p[1] / 2 - ymid) * s, (p[2] / 2 - zmin + 0.5) * s))
        return index[p]

    for (i, j, k), h in vox.v.items():
        # bruit ±3.5% par voxel + dégradé bas -> haut : la grille reste visible
        f = (1 + rng.uniform(-0.035, 0.035)) * (0.86 + 0.14 * (k - zmin) / (zmax - zmin))
        col = tuple(lineaire(min(1, c * f)) for c in hexc(h)) + (1,)
        for n, u, w in FACES:
            if (i + n[0], j + n[1], k + n[2]) in vox.v:
                continue
            c2 = (2 * i + n[0], 2 * j + n[1], 2 * k + n[2])  # coordonnées doublées = entiers
            coins = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
            faces.append([sommet(tuple(c2[a] + du * u[a] + dw * w[a] for a in range(3))) for du, dw in coins])
            couleurs.append(col)

    me = bpy.data.meshes.new(nom)
    me.from_pydata(sommets, [], faces)
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for poly, col in zip(me.polygons, couleurs):
        for li in poly.loop_indices:
            attr.data[li].color = col

    mat = bpy.data.materials.new(nom)
    try:
        mat.use_nodes = True
    except AttributeError:
        pass
    nodes = mat.node_tree.nodes
    bsdf = nodes['Principled BSDF']
    vc = nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    mat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.85
    me.materials.append(mat)

    obj = bpy.data.objects.new(nom, me)
    bpy.context.scene.collection.objects.link(obj)
    print(nom, len(vox.v), 'voxels', len(faces) * 2, 'triangles')
    return obj


bpy.ops.wm.read_factory_settings(use_empty=True)
os.makedirs(OUT, exist_ok=True)
objets = []
for nom, fn in [('Pyrolis', pyrolis), ('Feuillot', feuillot), ('Aquali', aquali), ('Voltichou', voltichou)]:
    obj = construire(nom, fn())
    for o in bpy.context.scene.objects:
        o.select_set(o == obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, nom + '.glb'), export_format='GLB', use_selection=True)
    objets.append(obj)

# Aperçu : les 4 côte à côte, vus de face en 3/4
if APERCU:
    for n, o in enumerate(objets):
        o.location.x = (n - 1.5) * 1.4
    sc = bpy.context.scene
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 6
    cam.location = (3.5, -5, 2.4)
    cible = bpy.data.objects.new('Cible', None)
    sc.collection.objects.link(cible)
    cible.location = (0, 0, 0.5)
    t = cam.constraints.new('TRACK_TO')
    t.target = cible
    sc.camera = cam
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'VERTEX' if 'VERTEX' in [e.identifier for e in sc.display.shading.bl_rna.properties['color_type'].enum_items] else 'ATTRIBUTE'
    sc.render.resolution_x, sc.render.resolution_y = 2000, 600
    sc.render.filepath = APERCU
    bpy.ops.render.render(write_still=True)
