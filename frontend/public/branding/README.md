# Dashboard Logo Assets

The dashboard sidebar uses the logo files in this folder.

Files used by the sidebar:
- `logo1.png`: color logo used in dark mode.
- `logo2.png`: black logo used in light mode.

Recommended format:
- `SVG` is best.
- Transparent `PNG` also works if you export at 2x or 3x size.
- Avoid `JPG` because it does not support transparency.

Current source dimensions:
- `logo1.png`: `1448 x 1086`.
- `logo2.png`: `1448 x 1086`.

How the app displays them:
- Open sidebar: the full logo is cropped into a `188 x 48` area.
- Closed sidebar: the shield is cropped and centered in a `40 x 40` area.

Style tips:
- Keep a transparent background.
- Leave some safe padding around the edges of the logo.
- Make the icon easy to recognize at small size.
- Avoid tiny text inside `logo-icon.svg`.
- Use colors with enough contrast for both light and dark sidebar themes.

The source PNGs include large margins, so the crop positions are defined in
`components/layout/dashboard-logo.tsx`.
