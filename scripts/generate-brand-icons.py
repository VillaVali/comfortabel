#!/usr/bin/env python3
"""Resize/pad the original logo only; no cropping, redrawing or recoloring.
Usage: python3 scripts/generate-brand-icons.py /path/to/original-logo.png
Requires Pillow for this development-only asset operation.
"""
import sys
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
source = Image.open(sys.argv[1]).convert('RGBA')
public = root / 'client/public'

def icon(size):
    # Entire wordmark fits inside the central 80%-diameter maskable safe circle.
    fitted = source.copy()
    fitted.thumbnail((round(size * .72), round(size * .72)), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (size, size), '#FAF9F7')
    canvas.alpha_composite(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2))
    return canvas.convert('RGB')

for size in (192, 512):
    image = icon(size)
    for name in (f'icons/icon-{size}.png', f'icons/comfortabel-logo-{size}-v2.png'):
        image.save(public / name, optimize=True)
for name in ('apple-touch-icon.png', 'icons/comfortabel-apple-touch-v2.png'):
    icon(180).save(public / name, optimize=True)
icon(64).save(public / 'favicon.ico', format='ICO', sizes=[(16,16), (32,32), (48,48), (64,64)])
print('Generated original-logo PWA, legacy, Apple and favicon assets.')
