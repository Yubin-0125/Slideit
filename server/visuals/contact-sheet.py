"""Show each licensed candidate in full, with a stable ID and its actual dimensions."""
import sys

from PIL import Image, ImageDraw, ImageFont


files = sys.argv[1:]
width, height = 448, 360
cols = min(4, len(files))
if all(path.endswith(".png") for path in files):
    cols = min(2 if len(files) <= 6 else 3, len(files))
    width, height = 528, 340
sheet = Image.new("RGB", (cols * width, ((len(files) + cols - 1) // cols) * height), "#f1f1f1")
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(size=24)
for index, path in enumerate(files):
    x, y = (index % cols) * width, (index // cols) * height
    with Image.open(path, formats=["JPEG","PNG"]) as photo:
        label = f"{index + 1:02d}    {photo.width} x {photo.height}"
        photo.thumbnail((width - 16, height - 52), Image.Resampling.LANCZOS)
        sheet.paste(photo, (x + (width - photo.width) // 2, y + (height - 44 - photo.height) // 2))
    draw.text((x + width // 2, y + height - 26), label, fill="#111111", font=font, anchor="mm")
sheet.save(sys.stdout.buffer, "JPEG", quality=93)
