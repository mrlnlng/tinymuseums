# Toolbar art

Copied from the owner's 2026-12-07 mock assets, then treated as input (not executed):

| file | source | note |
| --- | --- | --- |
| `backpack.svg`, `camera.svg`, `map.svg`, `mail.svg` | `/home/shan/Downloads/mocks/2026-12-07/toolbar/toolbar/*.svg` | cream glyphs on transparent |
| `backpack@2x.png`, `camera@2x.png`, `map@2x.png`, `mail@2x.png` | the SVGs | rasterized at 48 px |
| `backpack@3x.png`, ... | the SVGs | rasterized at 72 px |
| `home.png`, `settings.png` | `assets/ui/icon-home.png`, `assets/ui/settings.png` | existing ui atlas art |
| `home@2x.png`, ... | the ui art | rasterized at 64/96 px |
| `stamp.png` | `assets/economy/stamp.png` | existing stamp icon |
| `stamp@2x.png`, `stamp@3x.png` | the stamp | 44/66 px |
| `percy.png`, `percy@3x.png` | first idle frame of `assets/pieces/npc-percy-idle.png` | existing NPC sprite |

`scripts/build.sh` copies this directory to `TinyMuseums/toolbar/` beside `index.html`; `web/engine_template.html`
loads the SVGs/PNGs from there.
