# TurrisAlba `.github`

Organization profile repository for **[TurrisAlba](https://github.com/TurrisAlba)** (*The White Tower*).

## Structure

```text
.
├── profile/
│   ├── README.md               # Organization profile README displayed on github.com/TurrisAlba
│   └── assets/
│       ├── hero-crt.gif        # 888×498 (16:9) slow-motion cropped 3D white-phosphor pixel-CRT hero
│       ├── emblem-3d.gif       # 444×444 standalone slow-motion 3D double-serpent emblem
│       ├── divider-crt.svg     # Minimal slow-pulse phosphor divider (light & dark compatible)
│       └── repo-miv.svg        # Clickable minimalist index strip for TurrisAlba/mIV
├── scripts/
│   └── render_crt.mjs          # Zero-dependency 3D SDF & pixel-CRT GIF renderer (Node.js + FFmpeg)
└── README.md
```

## Public & Member View Parity

GitHub displays `.github/profile/README.md` **identically to both Public visitors and Organization Members** as long as:

1. `TurrisAlba/.github` stays **Public**.
2. No separate `.github-private/profile/README.md` overrides the member view.
3. All assets stay local under `profile/assets/` with no private URLs or third-party stat cards.

## Regenerating the 3D Animations

Requires **Node.js 18+** and **FFmpeg** (zero npm dependencies):

```bash
# Compare low-angle vs high-angle cropped framing
node scripts/render_crt.mjs --compare

# Quick 4-phase preview PNGs written to .preview/
node scripts/render_crt.mjs --preview

# Re-render profile/assets/hero-crt.gif and profile/assets/emblem-3d.gif
node scripts/render_crt.mjs
```
