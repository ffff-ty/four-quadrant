"""Generate the PWA icons: a tiny version of the four-quadrant grid."""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "icons"))
os.makedirs(OUT, exist_ok=True)

BG = (246, 236, 220)
COLORS = {
    "q1": (214, 116, 84),    # important + urgent  (top right)
    "q2": (108, 166, 194),   # important, not urgent (top left)
    "q3": (131, 178, 121),   # urgent, not important (bottom right)
    "q4": (189, 171, 142),   # neither (bottom left)
}


def render(size: int, pad_ratio: float) -> Image.Image:
    ss = 4
    S = size * ss
    img = Image.new("RGB", (S, S), BG)
    d = ImageDraw.Draw(img)

    m = S * pad_ratio
    span = S - 2 * m
    gap = span * 0.075
    cell = (span - gap) / 2
    r = cell * 0.21

    pos = {
        "q2": (m, m),
        "q1": (m + cell + gap, m),
        "q4": (m, m + cell + gap),
        "q3": (m + cell + gap, m + cell + gap),
    }
    for key, (x, y) in pos.items():
        d.rounded_rectangle([x, y, x + cell, y + cell], radius=r, fill=COLORS[key])

    # a small white check inside the "important & urgent" cell
    x0, y0 = pos["q1"]
    cx, cy = x0 + cell / 2, y0 + cell / 2
    lw = max(2, int(cell * 0.075))
    d.line([(cx - cell * 0.17, cy + cell * 0.01),
            (cx - cell * 0.03, cy + cell * 0.16),
            (cx + cell * 0.19, cy - cell * 0.15)],
           fill=(255, 253, 247), width=lw, joint="curve")
    # round the check's stroke ends
    rad = lw / 2
    for px, py in [(cx - cell * 0.17, cy + cell * 0.01), (cx + cell * 0.19, cy - cell * 0.15)]:
        d.ellipse([px - rad, py - rad, px + rad, py + rad], fill=(255, 253, 247))

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    render(192, 0.13).save(os.path.join(OUT, "icon-192.png"), optimize=True)
    render(512, 0.13).save(os.path.join(OUT, "icon-512.png"), optimize=True)
    render(512, 0.19).save(os.path.join(OUT, "icon-maskable-512.png"), optimize=True)
    render(180, 0.13).save(os.path.join(OUT, "apple-touch-icon.png"), optimize=True)
    render(32, 0.10).save(os.path.join(OUT, "favicon-32.png"), optimize=True)
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
