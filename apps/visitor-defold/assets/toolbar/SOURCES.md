# Toolbar art

Artwork comes from the owner's toolbar mocks and the existing game atlases.

| file | source | note |
| --- | --- | --- |
| `backpack@2x.png`, `backpack@3x.png`, `map@2x.png`, `map@3x.png` | the owner's 2026-12-16 color PNGs | fitted to 48 and 72 px transparent squares |
| `backpack.svg`, `camera.svg`, `map.svg`, `mail.svg` | `/home/shan/Downloads/mocks/2026-12-07/toolbar/toolbar/*.svg` | cream glyphs on transparent |
| `camera@2x.png`, `camera@3x.png` | the owner's illustrated camera PNG | fitted to 48 and 72 px transparent squares |
| `mail@2x.png`, `mail@3x.png` | `mail.svg` | rasterized at 48 and 72 px |
| `home.png`, `settings.png` | `assets/ui/icon-home.png`, `assets/ui/settings.png` | existing ui atlas art |
| `home@2x.png`, ... | the ui art | rasterized at 64/96 px |
| `stamp.png` | `assets/economy/stamp.png` | existing stamp icon |
| `stamp@2x.png`, `stamp@3x.png` | the stamp | 44/66 px |
| `percy.png`, `percy@3x.png` | first idle frame of `assets/pieces/npc-percy-idle.png` | existing NPC sprite |

`scripts/build.sh` copies this directory to `TinyMuseums/toolbar/` beside `index.html`; `web/engine_template.html`
loads the SVGs/PNGs from there.
