#!/usr/bin/env python3
"""Génère les versions réduites (480 px et 800 px, WebP) de chaque photo de /photos-pays et /photos-canada.

Sur téléphone, une photo s'affiche à ~360-390 px : le navigateur choisit la version adaptée grâce à `srcset`
(voir client/src/lib/responsivePhoto.ts). Les JPEG d'origine ne sont pas modifiés. Relancer le script après
l'ajout d'une photo ; il ne refait que ce qui manque.
"""
import glob, os
from PIL import Image

WIDTHS = (480, 800)
root = os.path.join(os.path.dirname(__file__), "..", "client", "public")
made = 0
for f in sorted(glob.glob(os.path.join(root, "photos-*", "*.jpg"))):
    base = f[:-4]
    im = None
    for w in WIDTHS:
        out = f"{base}-{w}.webp"
        if os.path.exists(out):
            continue
        im = im or Image.open(f).convert("RGB")
        if im.width <= w:
            continue
        h = round(im.height * w / im.width)
        im.resize((w, h), Image.LANCZOS).save(out, "WEBP", quality=72, method=6)
        made += 1
print(f"{made} variantes créées")
