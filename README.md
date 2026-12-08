# TurrisAlba `.github`

Organization profile repository for **[TurrisAlba](https://github.com/TurrisAlba)** (*The White Tower*).

## Structure

```text
.
├── profile/
│   ├── README.md               # Organization profile README displayed on github.com/TurrisAlba
│   └── assets/
│       ├── hero-crt.gif        # 888×444 animated Endfield Anchor-style 3D white-phosphor pixel-CRT hero
│       ├── emblem-3d.gif       # 444×444 standalone polyrhythmic 3D double-serpent Anchor emblem
│       ├── divider-crt.svg     # Animated white photon-pulse divider
│       ├── pillars-crt.svg     # Animated 3-pillar focus matrix card
│       ├── repo-miv.svg        # Clickable public repository card (TurrisAlba/mIV)
│       └── footer-crt.svg      # Closing White Tower phosphor seal
├── scripts/
│   └── render_crt.mjs          # Zero-dependency polyrhythmic 3D SDF & pixel-CRT GIF renderer
└── README.md
```

## Public & Member View Parity

GitHub shows `.github/profile/README.md` **identically to both Public visitors and Organization Members** as long as:

1. This repository (`TurrisAlba/.github`) remains **Public**.
2. There is **no** separate private `.github-private/profile/README.md` overriding the member view.
   - If you ever create `.github-private`, either omit `profile/README.md` inside it, or mirror `profile/README.md` with absolute public raw URLs (`https://raw.githubusercontent.com/TurrisAlba/.github/main/profile/assets/...`).
3. Every asset stays self-contained inside `profile/assets/` (no private attachment links, no private repo embeds, and no flaky third-party stat proxies).

## Regenerating the 3D Animations

Requires **Node.js 18+** and **FFmpeg** on `PATH` (no npm packages required):

```bash
# Quick 4-angle PNG preview (0°, 42°, 90°, 198°) written to .preview/
node scripts/render_crt.mjs --preview

# Re-render both profile/assets/hero-crt.gif and profile/assets/emblem-3d.gif
node scripts/render_crt.mjs

# Or render one target at a time
node scripts/render_crt.mjs --hero-only
node scripts/render_crt.mjs --emblem-only
```

## Publishing to GitHub

```bash
git init -b main
git remote add origin https://github.com/TurrisAlba/.github.git
git add .
git commit -m "feat: add 3D pixel-CRT organization profile README"
git push -u origin main
```
