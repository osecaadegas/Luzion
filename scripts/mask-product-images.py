"""Create alpha-only presentation masks; originals and RGB pixels stay untouched.

Run inventory-product-images.mjs first. Dependencies: requirements-product-images.txt.
The ONNX model runs locally; photographs are never uploaded to another service.
"""
import argparse
import hashlib
import json
import os
import re
from pathlib import Path

os.environ.setdefault('OMP_NUM_THREADS', '4')
import numpy as np
from PIL import Image
from rembg import new_session, remove
from scipy.ndimage import binary_dilation

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'assets/site/product-masks'
MANIFEST = ROOT / 'assets/site/product-image-masks-data.mjs'

def valid_png(path):
    try:
        with Image.open(path) as image:
            image.verify()
        return True
    except (OSError, ValueError):
        return False

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int)
    parser.add_argument('--model', default='isnet-general-use')
    parser.add_argument('--palette-model', default='u2netp')
    args = parser.parse_args()
    sources = json.loads((ROOT / 'private-media/product-image-inventory.json').read_text())
    if args.limit:
        sources = sources[:args.limit]
    OUTPUT.mkdir(exist_ok=True)
    sessions = {}
    manifest = {}
    report = []
    aligned_palettes = {}
    for index, src in enumerate(sources):
        source = ROOT / src.lstrip('/')
        if src.startswith('/media/'):
            source = ROOT / 'private-media/product-source-cache' / src[len('/media/'):].replace('/', '-')
        if not source.resolve().is_relative_to(ROOT):
            raise RuntimeError(f'Original outside the project: {src}')
        if not source.is_file():
            raise RuntimeError(f'Missing original: {src}')
        content = source.read_bytes()
        model = args.palette_model if '/tejadilho-' in src else args.model
        digest = hashlib.sha256(content + model.encode() + b':alpha-v1').hexdigest()[:20]
        destination = OUTPUT / f'{digest}.png'
        previous = OUTPUT / (hashlib.sha256(content + args.model.encode() + b':alpha-v1').hexdigest()[:20] + '.png')
        if valid_png(previous):
            destination = previous
        image = Image.open(source).convert('RGBA')
        original_alpha = np.array(image.getchannel('A'))
        if np.mean(original_alpha == 0) > .10:
            continue  # Already transparent, including the hand-approved SQ3/SQ4 views.
        # Roof palettes are recolours of the same photograph. Reuse a matte only
        # when dimensions and the surrounding scene still agree. A moved or new
        # photograph falls back to its own inference instead of inheriting a mask.
        group = re.sub(r'-cor-\d+(?=-vista-2\.|\.)', '-cor-palette', src)
        group = group if group != src else None
        sample = np.array(image.convert('RGB').resize((360, 270)))
        reference = aligned_palettes.get(group) if group else None
        if reference and reference['size'] == image.size:
            difference = np.max(np.abs(sample.astype(np.int16) - reference['rgb'].astype(np.int16)), axis=2)
            outside = reference['outside']
            if np.mean(difference[outside] > 24) < .003:
                destination = reference['path']
        if not valid_png(destination):
            if model not in sessions:
                sessions[model] = new_session(model)
            mask = remove(image, session=sessions[model], only_mask=True).convert('L')
            alpha = np.array(mask)
            # Solid paint must stay opaque. Retain the model's soft boundary/shadow.
            alpha[alpha >= 240] = 255
            alpha[alpha <= 8] = 0
            alpha = np.minimum(alpha, original_alpha)
            mask = Image.fromarray(alpha)
            # White RGB + alpha yields a compact PNG mask, with no edited photograph.
            matte = Image.new('LA', image.size, 255)
            matte.putalpha(mask)
            temporary = destination.with_suffix('.tmp')
            matte.save(temporary, format='PNG', optimize=True)
            temporary.replace(destination)
        with Image.open(destination) as matte:
            alpha = np.array(matte.getchannel('A'))
            opaque = float(np.mean(alpha >= 240))
            clear = float(np.mean(alpha == 0))
            if opaque < .015 or clear < .07 or matte.size != image.size:
                raise RuntimeError(f'Unsafe mask, requires inspection: {src}, foreground={opaque}, clear={clear}')
            if group and group not in aligned_palettes:
                reduced = np.array(matte.getchannel('A').resize((360,270)))
                aligned_palettes[group] = {'size': image.size, 'path': destination, 'rgb': sample,
                                           'outside': ~binary_dilation(reduced > 8, iterations=4)}
        manifest[src] = '/assets/site/product-masks/' + destination.name
        report.append({'source': src, 'mask': manifest[src], 'foreground': round(opaque, 4), 'clear': round(clear, 4)})
        if index % 20 == 0:
            print(f'{index + 1}/{len(sources)}: {src}', flush=True)
    MANIFEST.write_text('// Generated by scripts/mask-product-images.py. Original RGB photography is unchanged.\nexport const productImageMasks = ' + json.dumps(manifest, ensure_ascii=False, indent=2) + ';\n', encoding='utf-8')
    (ROOT / 'private-media/product-mask-report.json').write_text(json.dumps(report, indent=2))
    print(f'{len(manifest)} masks ready; {len(sources) - len(manifest)} already transparent.', flush=True)

if __name__ == '__main__':
    main()
