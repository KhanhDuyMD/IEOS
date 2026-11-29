from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).parents[1]
SOURCE_LOGO = Path(r"C:\Users\ntkdu\AppData\Local\Temp\codex-clipboard-87360090-43b2-4369-ba95-a23723dccc87.png")
SOURCE_ICON = Path(r"C:\Users\ntkdu\AppData\Local\Temp\codex-clipboard-ce56422c-f2f0-43d2-b03b-bdf659cfd573.png")


def transparent_logo(source_logo: Path) -> Image.Image:
    image = Image.open(source_logo).convert("RGBA")
    pixels = []
    for red, green, blue, _alpha in image.getdata():
        alpha = 0 if red > 247 and green > 247 and blue > 247 else 255
        pixels.append((red, green, blue, alpha))
    image.putdata(pixels)
    bbox = image.getbbox()
    return image.crop(bbox) if bbox else image


def square_icon(source_icon: Path) -> Image.Image:
    image = Image.open(source_icon).convert("RGBA")
    bbox = image.getchannel("A").getbbox()
    if bbox:
        image = image.crop(bbox)
    size = max(image.size)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(image, ((size - image.width) // 2, (size - image.height) // 2), image)
    return canvas


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build IEOS web and launcher brand assets.")
    parser.add_argument("--logo", type=Path, help="source logo PNG path")
    parser.add_argument("--icon", type=Path, help="source icon PNG path")
    args = parser.parse_args(argv)

    web = ROOT / "apps/web/public"
    packaging = ROOT / "packaging"
    outputs = (
        web / "ielts-study-logo.png",
        web / "ielts-study-icon.png",
        packaging / "ielts-study.ico",
    )

    explicit = args.logo is not None or args.icon is not None
    if explicit and (args.logo is None or args.icon is None):
        print("build_brand_assets: pass both --logo and --icon when regenerating assets.", file=sys.stderr)
        return 1

    source_logo = args.logo if args.logo is not None else SOURCE_LOGO
    source_icon = args.icon if args.icon is not None else SOURCE_ICON

    if not source_logo.is_file() or not source_icon.is_file():
        if not explicit and all(path.is_file() for path in outputs):
            print("brand assets already present; skipping rebuild (pass --logo and --icon to regenerate)")
            return 0
        missing = [str(p) for p in (source_logo, source_icon) if not p.is_file()]
        print(f"build_brand_assets: missing source asset(s): {', '.join(missing)}", file=sys.stderr)
        return 1

    web.mkdir(parents=True, exist_ok=True)
    packaging.mkdir(parents=True, exist_ok=True)
    transparent_logo(source_logo).save(outputs[0], optimize=True)
    icon = square_icon(source_icon)
    icon.save(outputs[1], optimize=True)
    icon.save(outputs[2], sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("brand assets built")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
