from __future__ import annotations

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).parents[1]
SOURCE_LOGO = Path(r"C:\Users\ntkdu\AppData\Local\Temp\codex-clipboard-87360090-43b2-4369-ba95-a23723dccc87.png")
SOURCE_ICON = Path(r"C:\Users\ntkdu\AppData\Local\Temp\codex-clipboard-ce56422c-f2f0-43d2-b03b-bdf659cfd573.png")


def transparent_logo() -> Image.Image:
    image = Image.open(SOURCE_LOGO).convert("RGBA")
    pixels = []
    for red, green, blue, _alpha in image.getdata():
        alpha = 0 if red > 247 and green > 247 and blue > 247 else 255
        pixels.append((red, green, blue, alpha))
    image.putdata(pixels)
    bbox = image.getbbox()
    return image.crop(bbox) if bbox else image


def square_icon() -> Image.Image:
    image = Image.open(SOURCE_ICON).convert("RGBA")
    bbox = image.getchannel("A").getbbox()
    if bbox:
        image = image.crop(bbox)
    size = max(image.size)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(image, ((size - image.width) // 2, (size - image.height) // 2), image)
    return canvas


def main() -> None:
    web = ROOT / "apps/web/public"
    packaging = ROOT / "packaging"
    web.mkdir(parents=True, exist_ok=True)
    packaging.mkdir(parents=True, exist_ok=True)
    transparent_logo().save(web / "ielts-study-logo.png", optimize=True)
    icon = square_icon()
    icon.save(web / "ielts-study-icon.png", optimize=True)
    icon.save(packaging / "ielts-study.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("brand assets built")


if __name__ == "__main__":
    main()
