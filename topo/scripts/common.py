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
