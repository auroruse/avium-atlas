"""Shared helpers for the topography build. Run with the venv python, -I."""
import os, numpy as np
os.environ.setdefault("GDAL_PAM_ENABLED", "NO")
import rasterio
import warnings
warnings.filterwarnings("ignore", category=rasterio.errors.NotGeoreferencedWarning)

TOPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP = os.path.dirname(TOPO)
# fitregion.py runs the border fit on a cropped copy of the inputs: FIT_MAP (src/data/), FIT_LAYERS and FIT_WORK point at it
LAYERS = os.environ.get("FIT_LAYERS") or os.path.join(MAP, "layers")
MAP = os.environ.get("FIT_MAP") or MAP
DATA = os.path.join(TOPO, "data")
WORK = os.environ.get("FIT_WORK") or os.path.join(TOPO, "work")

def read_png(path):
    """-> uint8 array (H, W, C)"""
    with rasterio.open(path) as ds:
        return np.moveaxis(ds.read(), 0, -1)

def write_png(path, arr, zlevel=6):
    """zlevel: zlib effort, 1-9. The pixels are the same at any level; 1 writes a 12000 px layer several times faster"""
    arr = np.asarray(arr)
    if arr.ndim == 2:
        arr = arr[:, :, None]
    h, w, c = arr.shape
    with rasterio.open(path, "w", driver="PNG", width=w, height=h, count=c, dtype=arr.dtype, ZLEVEL=zlevel) as ds:
        ds.write(np.moveaxis(arr, -1, 0))


class MapShift:
    """work/mapshift.npy (coastfit.py): the ground at a map position is the ground the warps and relax.py have at that
    position plus the shift there. x and y shift in px of the 6000 grid, given at the centre of every 2x2 block.
    Positions here are continuous: px k of the 6000 grid has its centre at k + 0.5, px g of the 12000 grid at (g + 0.5) / 2."""
    def __init__(self, work=None):
        f = os.path.join(work or WORK, "mapshift.npy"); self.U = np.load(f) if os.path.exists(f) else None
    def pull(self, x6, y6):
        """map positions -> where their ground stood before the fit"""
        if self.U is None: return x6, y6
        from scipy import ndimage as ndi
        g = [np.asarray(y6, np.float32) / 2 - 0.5, np.asarray(x6, np.float32) / 2 - 0.5]
        return (x6 + ndi.map_coordinates(self.U[..., 0], g, order=1, mode="nearest"), y6 + ndi.map_coordinates(self.U[..., 1], g, order=1, mode="nearest"))
    def pull12(self, yy, xx):
        """px indices of the 12000 grid -> the 12000 grid indices their ground is read at"""
        sx, sy = self.pull((xx + 0.5) / 2, (yy + 0.5) / 2); return 2 * sy - 0.5, 2 * sx - 0.5
    def push(self, x6, y6, rounds=40):
        """the other way: where ground that stood at a position stands after the fit"""
        x6 = np.asarray(x6, np.float64); y6 = np.asarray(y6, np.float64); px = x6.copy(); py = y6.copy()
        if self.U is None: return px, py
        for k in range(3 * rounds):                 # plain steps first, then half steps for the few points that hop about
            sx, sy = self.pull(px, py); f = 1.0 if k < rounds else 0.5; px += f * (x6 - sx); py += f * (y6 - sy)
        return px, py
