# Product photography and framing

Product detail galleries always show the complete photograph (`object-fit: contain`).
The main image is positioned inside the bounded frame, so CSS Grid cannot grow it
beyond the frame on tablets or ultrawide screens. Source framing metadata remains
in the CMS; it is not deleted or rewritten.

Backgrounds are removed with separate alpha masks in `assets/site/product-masks/`.
The source JPEG/PNG files, colours and RGB pixels are unchanged. The shared
`assets/site/product-image-mask.mjs` applies the matching mask to server-rendered
images, colour changes, thumbnails, the enlarged view, catalogue and CRM covers.
It also clears the previous mask when changing to an already transparent image.
Posters retain their original artwork. Banners and page heroes are outside this
inventory, as are interior and wheel samples.

## Updating the local image inventory

This is optional asset preparation, never a production runtime dependency:

```powershell
python -m venv private-media/background-env
private-media/background-env/Scripts/python -m pip install -r scripts/requirements-product-images.txt
node --env-file=.env scripts/inventory-product-images.mjs --cms
$env:U2NET_HOME = Join-Path (Get-Location) 'private-media/models'
private-media/background-env/Scripts/python scripts/mask-product-images.py
```

Omit `--cms` for a completely offline catalogue inventory. With `--cms`, the
existing environment credentials only read published product data; there are no
database updates. Published Storage photographs are cached only in the ignored
`private-media/product-source-cache/` directory; their routes and permissions stay
unchanged. Only their masks are committed. The local ONNX models download once. Images are processed
locally, with no external image upload.

The detailed source photographs use IS-Net; the smaller legacy roof simulations
use U2-NetP. Existing detailed masks are retained on reruns. Masks are keyed by
source content and model version for safe reruns. Roof colour
simulations reuse a mask only within the same model, view and roof family, with
matching dimensions and an unchanged surrounding scene. Other sources get their
own segmentation. Already transparent photographs keep their original alpha.
The script rejects missing inputs, dimension mismatches and empty/full masks.

Before committing, review representative photographs of every model, including
white/black paint, both views and roof finishes. Check gallery, zoom and thumbnails
at 360, 390, 430, 768, 1024, 1280, 1440, 1920 and 2560px. Run the project checks,
tests and production build. Commit the generated manifest and referenced masks;
do not commit the local virtual environment, model weights or temporary reports.
