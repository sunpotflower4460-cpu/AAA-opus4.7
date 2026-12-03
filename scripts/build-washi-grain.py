"""Render original, seamless paper relief for the app and Canvas export.

Requires Pillow and NumPy. The PNGs are transparent so a sheet keeps its own color.
"""

from pathlib import Path
from random import Random
import math

import numpy as np
from PIL import Image, ImageDraw


SIZE = 864
SUPERSAMPLE = 2
OUT = Path(__file__).resolve().parents[1] / "public" / "papers" / "washi"


def formation_noise(rng, cells):
    """Interpolate across a wrapped border so density continues into the next tile."""
    cell_size = SIZE // cells
    grid = rng.normal(size=(cells, cells)).astype(np.float32)
    padded = Image.fromarray(np.pad(grid, 2, mode="wrap"))
    border = cell_size * 2
    field = padded.resize((SIZE + border * 2,) * 2, Image.Resampling.BICUBIC)
    return np.asarray(field.crop((border, border, border + SIZE, border + SIZE)))


def draw_fibers(rng, density, count, lengths, widths):
    edge = SIZE * SUPERSAMPLE
    image = Image.new("L", (edge, edge))
    draw = ImageDraw.Draw(image)
    for _ in range(count):
        x, y = rng.randrange(SIZE), rng.randrange(SIZE)
        # Fibers tend to collect in denser pockets of the wet sheet.
        if density[y, x] < -0.45 and rng.random() < 0.55:
            continue
        angle = rng.uniform(0, math.tau)
        dx, dy = math.cos(angle), math.sin(angle)
        length = rng.uniform(*lengths) * rng.uniform(0.68, 1.12)
        bend = rng.uniform(-0.25, 0.25) * length
        kink = rng.uniform(-0.045, 0.045) * length
        width = rng.uniform(*widths)
        height = rng.uniform(72, 230)
        points = []
        for step in range(11):
            t = step / 10
            curve = bend * math.sin(math.pi * t) + kink * math.sin(math.tau * t)
            points.append(((x + dx * length * t - dy * curve) * SUPERSAMPLE,
                           (y + dy * length * t + dx * curve) * SUPERSAMPLE))

        # Stamp a copy on the opposite edge only where the fiber crosses it.
        xs, ys = zip(*points)
        x_offsets = [0] + ([edge] if min(xs) < 3 else []) + ([-edge] if max(xs) >= edge - 3 else [])
        y_offsets = [0] + ([edge] if min(ys) < 3 else []) + ([-edge] if max(ys) >= edge - 3 else [])
        for offset_x in x_offsets:
            for offset_y in y_offsets:
                for step, (start, end) in enumerate(zip(points, points[1:])):
                    taper = math.sin(math.pi * (step + 0.5) / 10) ** 0.55
                    draw.line(((start[0] + offset_x, start[1] + offset_y), (end[0] + offset_x, end[1] + offset_y)),
                              fill=round(height * taper), width=max(1, round(width * taper * SUPERSAMPLE)))

    return np.asarray(image.resize((SIZE, SIZE), Image.Resampling.LANCZOS), dtype=np.float32) / 255


def save_relief(relief, filename, shadow, light, dark_strength, light_strength):
    # Indexed alpha preserves the fine relief with a small download and no baked color.
    steps = 48
    shadows = np.clip(np.rint(-relief * dark_strength / 2), 0, steps - 1).astype(np.uint8)
    lights = np.clip(np.rint(relief * light_strength / 2), 0, steps - 1).astype(np.uint8)
    pixels = np.where(shadows > 0, shadows, lights + steps)
    image = Image.fromarray(pixels).convert("P")
    image.putpalette([*shadow] * steps + [*light] * steps)
    image.save(OUT / filename, optimize=True, transparency=bytes(range(0, steps * 2, 2)) * 2)


def save_deckle(rng, ridges):
    """Light and shadow along the fringed lip of the sheet, at twice its screen size."""
    lip = 13 + 0.9 * formation_noise(rng, 24)[231] + 0.55 * formation_noise(rng, 144)[610]
    distance = np.arange(20)[:, None] - lip
    reflected = 5.8 * np.exp(-((distance + 1.7) / 1.04) ** 2)
    cast = 6.4 * np.exp(-((distance - 0.35) / 1.16) ** 2)
    loose_fibers = ridges[272:292] * np.exp(-((distance + 1.0) / 3.6) ** 2)
    save_relief(reflected - cast + 7.2 * loose_fibers, "kozo-edge.png", (100, 72, 43), (255, 252, 237), 4.2, 13.5)


def main():
    rng = np.random.default_rng(731)
    fibers = Random(731)
    density = formation_noise(rng, 12)
    pulp = (1.20 * formation_noise(rng, 6) + 0.68 * density + 0.64 * formation_noise(rng, 36)
            + 0.42 * formation_noise(rng, 144) + 0.38 * formation_noise(rng, 288))
    buried = draw_fibers(fibers, density, 3700, (4, 20), (0.42, 1.25))
    exposed = draw_fibers(fibers, density, 510, (13, 58), (0.64, 2.0))
    ridges = buried * 0.48 + exposed
    # Grazing light catches the fibers and leaves a thin, uneven shadow beside each strand.
    shadow = np.roll(ridges, shift=(1, 1), axis=(0, 1))
    relief = pulp + 10.8 * (ridges - shadow) - 1.8 * exposed

    OUT.mkdir(parents=True, exist_ok=True)
    save_relief(relief, "kozo.png", (93, 68, 44), (255, 254, 247), 2.85, 15)
    save_relief(relief, "kozo-sumi.png", (8, 7, 6), (198, 175, 145), 9, 3.2)
    save_deckle(rng, ridges)


if __name__ == "__main__":
    main()
