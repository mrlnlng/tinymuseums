# Sniglet-Emoji.ttf

The painting viewer's plaque font (used only by `main/gui/viewer-body.font`). It is the bundled
`Sniglet-Regular.ttf` (SIL Open Font License, see `Sniglet-OFL.txt`) with the glyphs the browser's
font fallback supplies added, because Defold has no per-character fallback and drew a `.notdef`
dash for them (H2-27):

- ₊ ˚ ⊹ ⋆ ✦ ⭑ ✿ ♬ ⩊ ᐟ ݁ ˖ from DejaVu Sans, FreeSerif and FreeSans (free licences), and
- 📚 🦭 📺 🐈 🪩 🕺 🌊 🐥 🫧 from Noto Emoji (SIL OFL), plus 🍀 from FreeSerif.

Regenerate with `PYTHONPATH=<fontTools> python3 scripts/export-viewer-body-font.py`; the script
downloads nothing (Noto Emoji is left in `out/b2/` for the run). Existing Sniglet glyphs and metrics
are unchanged, so body copy outside the viewer is not affected.
