# Viewer bootstrap art

`viewer-backdrop.png` and `viewer-backdrop-wide.png` are the 1x exports of
`assets/ui/viewer-backdrop.png` (390x844) and `assets/ui/viewer-backdrop-wide.png` (938x528).
They are what `main/gui/viewer.atlas` packs into the first download so the viewer can open
before any lazy art arrives.

The 2x originals stay page-served (`assets/pieces/scenery-viewer-backdrop@2x.png` and
`scenery-viewer-backdrop-wide@2x.png`). `main/gui/viewer.gui_script` fetches them after the hall
has settled, or as soon as the viewer opens, and swaps them in; a native/offline build keeps the
1x atlas art. Regenerate the 1x files from the sources with:

```sh
python3 - <<'EOF'
from PIL import Image
for src, dst, size in [
    ("assets/ui/viewer-backdrop.png", "main/viewer/viewer-backdrop.png", (390, 844)),
    ("assets/ui/viewer-backdrop-wide.png", "main/viewer/viewer-backdrop-wide.png", (938, 528)),
]:
    Image.open(src).resize(size, Image.LANCZOS).save(dst, optimize=True)
EOF
```
