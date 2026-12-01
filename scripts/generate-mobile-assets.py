"""Генерация иконок и splash для Android/iOS и PWA из public/logo-mark.png.

Запуск:
    python scripts/generate-mobile-assets.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
PUBLIC_ICONS = ROOT / "public" / "icons"
LOGO = ROOT / "public" / "logo-mark.png"

ASSETS.mkdir(parents=True, exist_ok=True)
PUBLIC_ICONS.mkdir(parents=True, exist_ok=True)


def gradient(size, top, bottom):
    image = Image.new("RGB", (size, size), top)
    draw = ImageDraw.Draw(image)
    for y in range(size):
        ratio = y / max(1, size - 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3))
        draw.line([(0, y), (size, y)], fill=color)
    return image


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return mask


def compose_icon(size=1024, logo_ratio=0.72, rounded=True, background=True):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if background:
        base = gradient(size, (250, 251, 255), (228, 236, 255)).convert("RGBA")
        # мягкое светящееся пятно под логотипом
        glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        gdraw = ImageDraw.Draw(glow)
        gdraw.ellipse(
            [-size * 0.15, size * 0.15, size * 0.85, size * 1.1],
            fill=(99, 102, 241, 45),
        )
        glow = glow.filter(ImageFilter.GaussianBlur(size * 0.09))
        base = Image.alpha_composite(base, glow)
        canvas = base

    logo = Image.open(LOGO).convert("RGBA")
    target = round(size * logo_ratio)
    logo = logo.resize((target, target), Image.LANCZOS)
    offset = ((size - target) // 2, (size - target) // 2)
    canvas.alpha_composite(logo, offset)

    if rounded:
        canvas.putalpha(rounded_mask(size, round(size * 0.225)))
    return canvas


def compose_splash(size=2732, dark=True):
    top = (7, 11, 25) if dark else (242, 245, 255)
    bottom = (17, 26, 58) if dark else (226, 234, 255)
    canvas = gradient(size, top, bottom).convert("RGBA")

    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse(
        [size * 0.12, size * 0.2, size * 0.88, size * 0.8],
        fill=(99, 102, 241, 90) if dark else (99, 102, 241, 45),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.07))
    canvas = Image.alpha_composite(canvas, glow)

    logo_size = round(size * 0.26)
    logo = Image.open(LOGO).convert("RGBA").resize((logo_size, logo_size), Image.LANCZOS)
    # На тёмном фоне подложка помогает синему знаку не растворяться.
    card_size = round(logo_size * 1.24)
    card = Image.new("RGBA", (card_size, card_size), (0, 0, 0, 0))
    ImageDraw.Draw(card).rounded_rectangle(
        [0, 0, card_size - 1, card_size - 1],
        radius=round(card_size * 0.26),
        fill=(255, 255, 255, 250),
    )
    card.alpha_composite(logo, ((card_size - logo_size) // 2, (card_size - logo_size) // 2))
    canvas.alpha_composite(card, ((size - card_size) // 2, round(size * 0.38) - card_size // 2))

    title = "МОЙ КАНБАН"
    font = None
    for path in (
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ):
        try:
            font = ImageFont.truetype(path, round(size * 0.045))
            break
        except OSError:
            continue

    if font:
        draw = ImageDraw.Draw(canvas)
        box = draw.textbbox((0, 0), title, font=font)
        width = box[2] - box[0]
        draw.text(
            ((size - width) / 2, size * 0.55),
            title,
            font=font,
            fill=(255, 255, 255, 235) if dark else (49, 46, 129, 235),
        )
    return canvas.convert("RGB")


def save(image, path):
    image.save(path, format="PNG", optimize=True)
    print(f"  {path.relative_to(ROOT)}  {image.size[0]}x{image.size[1]}")


print("Иконки приложения:")
save(compose_icon(1024), ASSETS / "icon.png")
save(compose_icon(1024, logo_ratio=0.56, background=False, rounded=False), ASSETS / "icon-foreground.png")
save(gradient(1024, (246, 248, 255), (228, 236, 255)), ASSETS / "icon-background.png")

print("Splash:")
save(compose_splash(2732, dark=True), ASSETS / "splash.png")
save(compose_splash(2732, dark=False), ASSETS / "splash-dark.png")

print("PWA:")
save(compose_icon(192), PUBLIC_ICONS / "icon-192.png")
save(compose_icon(512), PUBLIC_ICONS / "icon-512.png")
save(compose_icon(180), PUBLIC_ICONS / "apple-touch-icon.png")
# maskable: без скруглений, логотип в безопасной зоне
save(compose_icon(512, logo_ratio=0.56, rounded=False), PUBLIC_ICONS / "maskable-512.png")

print("Готово.")
