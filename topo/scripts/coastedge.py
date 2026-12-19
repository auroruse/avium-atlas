"""The land's edge as the Political and Terrain maps draw it, shared by render.py (the ground under it) and coastsoft.py (the
nation fills over it): the drawn ground of layers/base.PNG (6000 px, doubled, so it steps in twos) smoothed as the Satellite map
smooths its land (hybrid.py: sigma 1.1 px of the 12000 grid, the half-way line sharpened back to about a pixel's blend).
-> alpha (12000 x 12000 float32, 1 on ground), the zone round the edge where it is between 0 and 1 or about to be, the ground"""
import os, numpy as np
from common import read_png, LAYERS
from scipy import ndimage as ndi
SIGMA, ZONE = 1.1, 4
def alpha():
    b = read_png(os.path.join(LAYERS, "base.PNG"))[..., :3].astype(np.int16)
    g6 = (np.abs(b - np.array([180, 179, 191], np.int16)) < 14).all(-1); del b
    ground = g6.repeat(2, 0).repeat(2, 1); del g6
    a = np.clip((ndi.gaussian_filter(ground.astype(np.float32), SIGMA) - 0.5) * 2.0 + 0.5, 0, 1)
    edge = ground ^ ndi.binary_erosion(ground)
    zone = ndi.binary_dilation(edge, iterations=ZONE)
    return a, zone, ground
