"""Local review only. Read pixels, report sizes and matches, never export reference crops."""
import base64
import io
import json
import sys

import numpy as np
from PIL import Image


def decode(data):
    with Image.open(io.BytesIO(base64.b64decode(data, validate=True)), formats=["JPEG", "PNG"]) as img:
        kind = img.format.lower()
        if getattr(img, "n_frames", 1) != 1 or img.getexif().get(274, 1) != 1:
            raise ValueError("Use a still image with upright pixels.")
        return img.convert("L"), kind


def views(image):
    # Remove differences in brightness and contrast. Compare several crops in both directions.
    small = image.copy()
    small.thumbnail((256, 256))
    w, h = small.size
    result = []
    for scale in (1, .95, .9, .85, .8, .75, .7):
        offsets = (0, .5, 1) if scale < 1 else (0,)
        for u in offsets:
            for v in offsets:
                x, y = (1-scale)*w*u, (1-scale)*h*v
                patch = small.resize((20, 20), Image.Resampling.BILINEAR,
                                     box=(x, y, min(w, x+w*scale), min(h, y+h*scale)))
                result.append(np.asarray(patch, dtype=np.float32))
    a = np.stack(result).reshape(-1, 400)
    a -= a.mean(axis=1, keepdims=True)
    return a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-6)


def compare(request):
    refs, previous, seen = [], [], []
    results = []
    for ref in request["references"]:
        img, _ = decode(ref["data"])
        for box in ref["regions"]:
            x, y, right, bottom = box
            if not (0 <= x < right <= img.width and 0 <= y < bottom <= img.height):
                raise ValueError("Invalid reference region")
            refs.append(views(img.crop(box)))
    for item in request["images"]:
        img, kind = decode(item["data"])
        a = views(img)
        both = np.concatenate((a, a.reshape(-1, 20, 20)[:, :, ::-1].reshape(-1, 400)))

        def similarity(b):
            return round(float(np.max(both @ b.T)), 5)

        scores = [similarity(b) for b in refs]
        best = int(np.argmax(scores))
        results.append(dict(id=item["id"], width=img.width, height=img.height, kind=kind,
                            region=best+1, reference=scores[best],
                            previous=max(map(similarity, previous), default=0),
                            duplicates=[key for key, b in seen if similarity(b) >= request["threshold"]]))
        if item["original"]:
            previous.append(a)
        else:
            seen.append((item["id"], a))
    return results


if __name__ == "__main__":
    json.dump(compare(json.load(sys.stdin)), sys.stdout)
