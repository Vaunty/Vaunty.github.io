"""Numpy-only geometry core for the 3D mascot (shared by Blender build + offline previews).

Model space: Blender convention, Z up, the frog faces -Y (toward the camera).
1 unit = 250 px of the 768 px source PNG; origin = where the head meets the base.
"""
import numpy as np

# ----------------------------------------------------------------------------- SDF primitives

def sd_ellipsoid(p, c, r):
    c = np.asarray(c, float); r = np.asarray(r, float)
    q = p - c
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def sd_capsule(p, a, b, r):
    a = np.asarray(a, float); b = np.asarray(b, float)
    pa = p - a; ba = b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0.0, 1.0)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - r


def sd_round_ecyl(p, c, rx, ry, z0, z1, rr):
    """Elliptic cylinder from z0 to z1 with every edge rounded by rr."""
    q = p - np.asarray(c, float)
    e = sd_ellipse2(q[..., 0], q[..., 1], rx - rr, ry - rr)
    zc = 0.5 * (z0 + z1); hz = 0.5 * (z1 - z0) - rr
    dz = np.abs(p[..., 2] - zc) - hz
    out = np.sqrt(np.maximum(e, 0) ** 2 + np.maximum(dz, 0) ** 2)
    return out + np.minimum(np.maximum(e, dz), 0) - rr


def sd_ellipse2(x, y, rx, ry):
    k0 = np.sqrt((x / rx) ** 2 + (y / ry) ** 2)
    k1 = np.sqrt((x / rx ** 2) ** 2 + (y / ry ** 2) ** 2)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


# ----------------------------------------------------------------------------- the frog

HEAD = {
    "lower":  ((0.00, -0.01, 0.35), (1.04, 0.83, 0.49)),
    "upper":  ((0.00, 0.02, 0.72), (0.98, 0.72, 0.52)),
    "humpL":  ((-0.38, -0.06, 1.05), (0.46, 0.40, 0.32)),
    "humpR":  ((0.38, -0.06, 1.05), (0.46, 0.40, 0.32)),
    "snout":  ((0.00, -0.28, 0.39), (0.84, 0.54, 0.34)),
    "plug":   ((0.00, 0.00, 0.10), (0.72, 0.58, 0.22)),
}
HEAD_K = {"body": 0.30, "snout": 0.22, "humps": 0.18, "plug": 0.04}
HEAD_CENTER = np.array([0.00, -0.02, 0.55])


def head_sdf(p, P=None, K=None):
    P = P or HEAD; K = K or HEAD_K
    e = lambda n: sd_ellipsoid(p, *P[n])
    d = smin(e("lower"), e("upper"), K["body"])
    d = smin(d, e("snout"), K["snout"])
    d = smin(d, smin(e("humpL"), e("humpR"), 0.08), K["humps"])
    d = smin(d, e("plug"), K["plug"])
    return d


BASE = dict(c=(0.0, 0.02, 0.0), rx_top=0.92, ry_top=0.78, rx_bot=1.18, ry_bot=0.98, z0=-1.15, z1=0.04, rr=0.16)
BASE_CENTER = np.array([0.0, 0.02, -0.555])


def base_radii_at_z(z):
    B = BASE
    t = np.clip((B["z1"] - z) / (B["z1"] - B["z0"]), 0.0, 1.0)
    s = t * t * (3.0 - 2.0 * t)
    rx = B["rx_top"] + (B["rx_bot"] - B["rx_top"]) * s
    ry = B["ry_top"] + (B["ry_bot"] - B["ry_top"]) * s
    return rx, ry


def base_sdf(p):
    B = BASE
    q = p - np.asarray(B["c"], float)
    rx, ry = base_radii_at_z(p[..., 2])
    rr = B["rr"]
    e = sd_ellipse2(q[..., 0], q[..., 1], rx - rr, ry - rr)
    zc = 0.5 * (B["z0"] + B["z1"]); hz = 0.5 * (B["z1"] - B["z0"]) - rr
    dz = np.abs(p[..., 2] - zc) - hz
    out = np.sqrt(np.maximum(e, 0) ** 2 + np.maximum(dz, 0) ** 2)
    return out + np.minimum(np.maximum(e, dz), 0) - rr


# ----------------------------------------------------------------------------- numeric helpers

def grad(sdf, p, h=1e-4):
    g = np.empty_like(p)
    for i in range(3):
        d = np.zeros(3); d[i] = h
        g[:, i] = (sdf(p + d) - sdf(p - d)) / (2 * h)
    return g


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def newton_project(p, sdf, steps=4):
    for _ in range(steps):
        f = sdf(p)
        g = grad(sdf, p)
        p = p - (f / np.maximum((g * g).sum(1), 1e-12))[:, None] * g
    return p


def edges_from_quads(Q):
    E = np.concatenate([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 3]], Q[:, [3, 0]]])
    E = np.sort(E, axis=1)
    return np.unique(E, axis=0)


def edges_from_faces(faces):
    E = []
    for f in faces:
        n = len(f)
        for i in range(n):
            a, b = f[i], f[(i + 1) % n]
            E.append((min(a, b), max(a, b)))
    return np.unique(np.array(E), axis=0)


def laplacian_relax(P, E, sdf, iters=12, lam=0.5, fixed=None):
    n = len(P)
    deg = np.bincount(E.ravel(), minlength=n).astype(float)
    deg[deg == 0] = 1
    for _ in range(iters):
        S = np.zeros_like(P)
        for i in range(3):
            S[:, i] = (np.bincount(E[:, 0], P[E[:, 1], i], n) + np.bincount(E[:, 1], P[E[:, 0], i], n))
        L = S / deg[:, None] - P
        N = unit(grad(sdf, P))
        L -= (L * N).sum(1)[:, None] * N
        if fixed is not None:
            L[fixed] = 0
        P = newton_project(P + lam * L, sdf, 3)
    return P


# ----------------------------------------------------------------------------- quad sphere mesher

def cube_sphere(n):
    """Equi-angular cube-sphere: unit directions (V,3) and outward quads (F,4)."""
    u = np.tan(np.linspace(-1, 1, n + 1) * np.pi / 4)
    U, Vv = np.meshgrid(u, u, indexing="ij")
    verts, quads, base = [], [], 0
    eye = np.eye(3)
    for axis in range(3):
        for sign in (-1.0, 1.0):
            a1, a2 = [i for i in range(3) if i != axis]
            P = np.zeros((n + 1, n + 1, 3))
            P[..., axis] = sign; P[..., a1] = U; P[..., a2] = Vv
            idx = np.arange((n + 1) ** 2).reshape(n + 1, n + 1) + base
            q = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
            if np.dot(np.cross(eye[a1], eye[a2]), eye[axis] * sign) < 0:
                q = q[:, ::-1]
            verts.append(P.reshape(-1, 3)); quads.append(q); base += (n + 1) ** 2
    V = np.concatenate(verts); Q = np.concatenate(quads)
    _, first, inv = np.unique(np.round(V, 6), axis=0, return_index=True, return_inverse=True)
    inv = np.asarray(inv).reshape(-1)
    return unit(V[first]), inv[Q]


def project_star(D, center, sdf, tmax=3.5, iters=44):
    lo = np.zeros(len(D)); hi = np.full(len(D), tmax)
    for _ in range(iters):
        mid = 0.5 * (lo + hi)
        inside = sdf(center + D * mid[:, None]) < 0
        lo = np.where(inside, mid, lo); hi = np.where(inside, hi, mid)
    t = 0.5 * (lo + hi)
    # star-shape sanity: nothing inside further out along the ray
    bad = np.zeros(len(D), bool)
    for s in (1.05, 1.15, 1.3, 1.6, 2.0):
        bad |= sdf(center + D * (t * s)[:, None]) < 0
    return center + D * t[:, None], bad


def mesh_star(sdf, center, n, relax_iters=10):
    D, Q = cube_sphere(n)
    P, bad = project_star(D, np.asarray(center, float), sdf)
    E = edges_from_quads(Q)
    P = laplacian_relax(P, E, sdf, iters=relax_iters)
    return P, Q, int(bad.sum())


# ----------------------------------------------------------------------------- surface nets mesher

def surface_nets(sdf, bmin, bmax, h, relax_iters=6):
    bmin = np.asarray(bmin, float); bmax = np.asarray(bmax, float)
    nx, ny, nz = (np.ceil((bmax - bmin) / h).astype(int) + 1)
    xs = bmin[0] + np.arange(nx) * h; ys = bmin[1] + np.arange(ny) * h; zs = bmin[2] + np.arange(nz) * h
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    G = sdf(np.stack([X, Y, Z], -1).reshape(-1, 3)).reshape(nx, ny, nz)
    S = G < 0
    cs = (nx - 1, ny - 1, nz - 1)
    acc = np.zeros(cs + (3,)); cnt = np.zeros(cs)
    corner = lambda o: (slice(o[0], o[0] + nx - 1), slice(o[1], o[1] + ny - 1), slice(o[2], o[2] + nz - 1))
    offs = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    edges = [(a, b) for a in offs for b in offs if sum(abs(np.subtract(a, b))) == 1 and a < b]
    I, J, K = np.meshgrid(np.arange(nx - 1), np.arange(ny - 1), np.arange(nz - 1), indexing="ij")
    base = np.stack([bmin[0] + I * h, bmin[1] + J * h, bmin[2] + K * h], -1)
    for a, b in edges:
        ga = G[corner(a)]; gb = G[corner(b)]
        cr = (ga < 0) != (gb < 0)
        t = np.where(cr, ga / np.where(cr, ga - gb, 1), 0)
        pa = base + np.array(a) * h; pb = base + np.array(b) * h
        acc += np.where(cr[..., None], pa + t[..., None] * (pb - pa), 0)
        cnt += cr
    active = cnt > 0
    vid = -np.ones(cs, int); vid[active] = np.arange(active.sum())
    V = acc[active] / cnt[active][:, None]
    quads = []
    # x-edges
    s0 = S[:-1, 1:-1, 1:-1]; s1 = S[1:, 1:-1, 1:-1]; m = s0 != s1
    i, j, k = np.nonzero(m); j += 1; k += 1
    q = np.stack([vid[i, j - 1, k - 1], vid[i, j, k - 1], vid[i, j, k], vid[i, j - 1, k]], 1)
    flip = ~S[i, j, k]  # inside at lower end -> keep
    q[flip] = q[flip][:, ::-1]; quads.append(q)
    # y-edges
    s0 = S[1:-1, :-1, 1:-1]; s1 = S[1:-1, 1:, 1:-1]; m = s0 != s1
    i, j, k = np.nonzero(m); i += 1; k += 1
    q = np.stack([vid[i - 1, j, k - 1], vid[i - 1, j, k], vid[i, j, k], vid[i, j, k - 1]], 1)
    flip = ~S[i, j, k]
    q[flip] = q[flip][:, ::-1]; quads.append(q)
    # z-edges
    s0 = S[1:-1, 1:-1, :-1]; s1 = S[1:-1, 1:-1, 1:]; m = s0 != s1
    i, j, k = np.nonzero(m); i += 1; j += 1
    q = np.stack([vid[i - 1, j - 1, k], vid[i, j - 1, k], vid[i, j, k], vid[i - 1, j, k]], 1)
    flip = ~S[i, j, k]
    q[flip] = q[flip][:, ::-1]; quads.append(q)
    Q = np.concatenate(quads)
    V = newton_project(V, sdf, 4)
    if relax_iters:
        V = laplacian_relax(V, edges_from_quads(Q), sdf, iters=relax_iters, lam=0.4)
    return V, Q


# ----------------------------------------------------------------------------- curves & tubes

def catmull_rom(ctrl, n):
    """Centripetal-ish uniform Catmull-Rom through ctrl (M,d) -> n samples, arc-length even."""
    ctrl = np.asarray(ctrl, float)
    P = np.vstack([2 * ctrl[0] - ctrl[1], ctrl, 2 * ctrl[-1] - ctrl[-2]])
    dense = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, 40, endpoint=False):
            t2, t3 = t * t, t * t * t
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                                + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    dense.append(ctrl[-1])
    dense = np.array(dense)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(dense, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, dense[:, i]) for i in range(dense.shape[1])], 1)


def transport_frames(path, up_hint):
    T = unit(np.gradient(path, axis=0))
    up = np.asarray(up_hint, float)
    N = np.empty_like(path); B = np.empty_like(path)
    n0 = up - (up @ T[0]) * T[0]
    if np.linalg.norm(n0) < 1e-6:
        n0 = np.cross(T[0], [1, 0, 0])
    N[0] = unit(n0)
    for i in range(1, len(path)):
        n = N[i - 1] - (N[i - 1] @ T[i]) * T[i]
        N[i] = unit(n)
    B = np.cross(T, N)
    return T, N, B


def sweep(path, ra, rb, n_around, N, B, caps=True):
    """Tube along path with per-ring radii ra (along N) and rb (along B).
    Returns verts (V,3), faces (list of tuples), ring index of each vertex (or -1 for caps)."""
    M = len(path)
    ph = np.linspace(0, 2 * np.pi, n_around, endpoint=False)
    ring = (path[:, None, :] + np.cos(ph)[None, :, None] * (ra[:, None, None] * N[:, None, :])
            + np.sin(ph)[None, :, None] * (rb[:, None, None] * B[:, None, :]))
    V = ring.reshape(-1, 3)
    faces = []
    for i in range(M - 1):
        for j in range(n_around):
            a = i * n_around + j; b = i * n_around + (j + 1) % n_around
            faces.append((a, b, b + n_around, a + n_around))
    if caps:
        T0 = unit(path[1] - path[0]); T1 = unit(path[-1] - path[-2])
        c0 = len(V); c1 = c0 + 1
        V = np.vstack([V, path[0] - T0 * 1e-4, path[-1] + T1 * 1e-4])
        for j in range(n_around):
            faces.append((c0, (j + 1) % n_around, j))
            last = (M - 1) * n_around
            faces.append((c1, last + j, last + (j + 1) % n_around))
    return V, faces


def capsule_profile(t, r0, cap0, cap1):
    """Radius along t in [0,1] with rounded (spherical) caps of parametric length cap0/cap1."""
    r = np.full_like(t, r0, dtype=float)
    a = t < cap0
    r[a] = r0 * np.sqrt(np.clip(1 - ((cap0 - t[a]) / cap0) ** 2, 0, 1))
    b = t > 1 - cap1
    r[b] = r0 * np.sqrt(np.clip(1 - ((t[b] - (1 - cap1)) / cap1) ** 2, 0, 1))
    return np.maximum(r, r0 * 0.02)


# ----------------------------------------------------------------------------- surface placement

def surface_point_front(sdf, x, z, y_from=-3.0, y_to=0.6, iters=40):
    """Hit point of a ray travelling +Y at (x, z): the front surface."""
    x = np.atleast_1d(np.asarray(x, float)); z = np.atleast_1d(np.asarray(z, float))
    lo = np.full(len(x), y_from); hi = np.full(len(x), y_to)
    # march to first inside sample, then bisect
    ys = np.linspace(y_from, y_to, 400)
    hit = np.full(len(x), np.nan)
    for i in range(len(x)):
        pts = np.stack([np.full_like(ys, x[i]), ys, np.full_like(ys, z[i])], 1)
        f = sdf(pts)
        idx = np.nonzero(f < 0)[0]
        if len(idx) == 0:
            continue
        a, b = ys[max(idx[0] - 1, 0)], ys[idx[0]]
        for _ in range(iters):
            m = 0.5 * (a + b)
            if sdf(np.array([[x[i], m, z[i]]]))[0] < 0:
                b = m
            else:
                a = m
        hit[i] = 0.5 * (a + b)
    return np.stack([x, hit, z], 1)


def surface_point_azimuth(sdf, theta, z, axis_xy=(0.0, 0.0), r_max=2.5, iters=40):
    """Ray from the vertical axis outward at azimuth theta (0 = facing -Y, + toward +X)."""
    theta = np.atleast_1d(theta); z = np.atleast_1d(z)
    d = np.stack([np.sin(theta), -np.cos(theta), np.zeros_like(theta)], 1)
    o = np.stack([np.full_like(theta, axis_xy[0]), np.full_like(theta, axis_xy[1]), z], 1)
    lo = np.zeros(len(theta)); hi = np.full(len(theta), r_max)
    for _ in range(iters):
        m = 0.5 * (lo + hi)
        inside = sdf(o + d * m[:, None]) < 0
        lo = np.where(inside, m, lo); hi = np.where(inside, hi, m)
    return o + d * (0.5 * (lo + hi))[:, None]


def azimuth_for_x(sdf, x_target, z, axis_xy=(0.0, 0.0)):
    """Find azimuth whose surface hit has the requested front-view X (clamped to the silhouette)."""
    x_target = np.atleast_1d(np.asarray(x_target, float)); z = np.atleast_1d(np.asarray(z, float))
    out = np.empty_like(x_target)
    th = np.linspace(-1.5, 1.5, 301)
    for i in range(len(x_target)):
        pts = surface_point_azimuth(sdf, th, np.full_like(th, z[i]), axis_xy)
        xs = pts[:, 0]
        # monotonic section around front
        k = np.argmin(np.abs(xs - x_target[i]))
        if x_target[i] > xs.max():
            k = int(np.argmax(xs))
        if x_target[i] < xs.min():
            k = int(np.argmin(xs))
        out[i] = th[k]
    return out


# ----------------------------------------------------------------------------- round-cone chains

def sd_round_cone(p, a, b, r1, r2):
    """Inigo Quilez round cone (capsule with different end radii), vectorised over p."""
    a = np.asarray(a, float); b = np.asarray(b, float)
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = p - a
    y = pa @ ba
    z = y - l2
    x2v = pa * l2 - np.outer(y, ba)
    x2 = np.sum(x2v * x2v, axis=-1)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d_end = np.sqrt(x2 + z2) * il2 - r2
    d_start = np.sqrt(x2 + y2) * il2 - r1
    d_mid = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    return np.where(np.sign(z) * a2 * z2 > k, d_end, np.where(np.sign(y) * a2 * y2 < k, d_start, d_mid))


def sd_chain(p, C, R):
    d = np.full(len(p), 1e9)
    for i in range(len(C) - 1):
        d = np.minimum(d, sd_round_cone(p, C[i], C[i + 1], R[i], R[i + 1]))
    return d


# ----------------------------------------------------------------------------- 2D polygon helpers + bubble

def point_in_polygon(P, C):
    x, y = P[:, 0][:, None], P[:, 1][:, None]
    x1, y1 = C[:, 0][None], C[:, 1][None]
    x2, y2 = np.roll(C[:, 0], -1)[None], np.roll(C[:, 1], -1)[None]
    cond = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / np.where(np.abs(y2 - y1) < 1e-12, 1e-12, y2 - y1) + x1)
    return np.count_nonzero(cond, axis=1) % 2 == 1


def dist_to_polygon(P, C):
    A = C[None]; B = np.roll(C, -1, 0)[None]; X = P[:, None]
    AB = B - A; t = np.clip(np.sum((X - A) * AB, -1) / np.maximum(np.sum(AB * AB, -1), 1e-12), 0, 1)
    return np.min(np.linalg.norm(X - (A + t[..., None] * AB), axis=-1), axis=1)


def poisson_bubble(C, Q, res=0.01, iters=4000):
    """Soap-bubble height (0 on the outline, smooth inside, max 1) sampled at Q (N,2)."""
    lo = C.min(0) - 3 * res; hi = C.max(0) + 3 * res
    nx = int(np.ceil((hi[0] - lo[0]) / res)) + 1; ny = int(np.ceil((hi[1] - lo[1]) / res)) + 1
    gx, gy = np.meshgrid(lo[0] + np.arange(nx) * res, lo[1] + np.arange(ny) * res)
    inside = point_in_polygon(np.stack([gx.ravel(), gy.ravel()], 1), C).reshape(ny, nx)
    u = np.zeros((ny, nx))
    src = res * res
    for _ in range(iters):  # Jacobi with over-relaxation
        un = 0.25 * (np.roll(u, 1, 0) + np.roll(u, -1, 0) + np.roll(u, 1, 1) + np.roll(u, -1, 1) + src)
        u = np.where(inside, un, 0.0)          # plain Jacobi (weighted Jacobi diverges for w > 1)
    u /= max(u.max(), 1e-12)
    fx = np.clip((Q[:, 0] - lo[0]) / res, 0, nx - 1.001); fy = np.clip((Q[:, 1] - lo[1]) / res, 0, ny - 1.001)
    i0 = np.floor(fx).astype(int); j0 = np.floor(fy).astype(int); ax = fx - i0; ay = fy - j0
    v = (u[j0, i0] * (1 - ax) * (1 - ay) + u[j0, i0 + 1] * ax * (1 - ay)
         + u[j0 + 1, i0] * (1 - ax) * ay + u[j0 + 1, i0 + 1] * ax * ay)
    return np.clip(v, 0, 1)
