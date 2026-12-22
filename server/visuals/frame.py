"""Render a bounded source region into one portable v1 picture object."""
import sys
import json
from PIL import Image, ImageOps, ImageDraw, ImageFilter, ImageStat, ImageColor

Image.MAX_IMAGE_PIXELS = 25_000_000
opts = json.loads(sys.argv[1])
w, h = opts["size"]
if not (0 < w <= 1920 and 0 < h <= 1080):
    raise ValueError("invalid destination")


def cutout(img):
    # Only erase a nearly flat border connected to the edge. Preserve white
    # highlights and dark texture inside the subject, including line drawings.
    small = img.copy()
    small.thumbnail((448,448))
    x, y = small.size
    edges = [small.getpixel((a,b)) for a in range(0,x,3) for b in (0,y-1)]
    edges += [small.getpixel((a,b)) for b in range(0,y,3) for a in (0,x-1)]
    bg = tuple(sorted(ch)[len(edges)//2] for ch in zip(*edges))
    if sum(max(abs(a-b) for a,b in zip(color,bg))<=13 for color in edges)<.96*len(edges):
        raise ValueError("busy border")
    from PIL import ImageChops
    diff = ImageChops.difference(small, Image.new("RGB",small.size,bg))
    red,green,blue=diff.split()
    matte=ImageChops.lighter(ImageChops.lighter(red,green),blue).point(lambda n: 0 if n<20 else 255)
    matte=ImageOps.expand(matte,1,fill=0)
    ImageDraw.floodfill(matte,(0,0),128)
    alpha=matte.crop((1,1,x+1,y+1)).point(lambda n: 0 if n==128 else 255)
    if not 22 < ImageStat.Stat(alpha).mean[0] < 205:
        raise ValueError("ambiguous silhouette")
    alpha=alpha.resize(img.size,Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.85))
    img.putalpha(alpha)


with Image.open(sys.stdin.buffer,formats=["JPEG","PNG"]) as src:
    if src.width*src.height>25_000_000:
        raise ValueError("pixel budget")
    img=ImageOps.exif_transpose(src).convert("RGB")
    # A source grayscale ICC profile cannot be assigned to the new RGBA image.
    img.info.clear()
    l,t,r,b=opts["crop"]
    if not 0<=l<r<=1.00001 or not 0<=t<b<=1.00001:
        raise ValueError("crop bounds")
    bounds=tuple(round(v*d) for v,d in zip((l,t,r,b),img.size*2))
    if bounds[2]-bounds[0]<w or bounds[3]-bounds[1]<h:
        raise ValueError("insufficient resolution")
    img=img.resize((w,h),Image.Resampling.LANCZOS,box=bounds)
    mode=opts.get("mode")
    if mode=="matte":
        cutout(img)
    if mode=="loupe":
        # Do not call out a blank region. Require local structure at the
        # indicated point and stay on the original subject instead of guessing.
        u,v=opts["point"]
        x,y=round(u*w),round(v*h)
        rx=max(6,w//10)
        patch=img.crop((max(0,x-rx),max(0,y-rx),min(w,x+rx),min(h,y+rx)))
        if max(ImageStat.Stat(patch).stddev)<14 or min(x,y,w-x,h-y)<min(w,h)*.15:
            raise ValueError("ambiguous focus")
        if opts.get("matte"):
            center=img.crop((x-7,y-7,x+7,y+7)).convert("L")
            lo,hi=center.getextrema()
            if lo>=240 or hi<=15:
                raise ValueError("marker on blank matte")
        mask=Image.new("L",(w*3,h*3))
        ImageDraw.Draw(mask).ellipse((0,0,w*3-1,h*3-1),fill=255)
        img.putalpha(mask.resize(img.size,Image.Resampling.LANCZOS))
    if mode in ("left","right"):
        # The side carrying text has a contrast floor, with a smooth fade to the focal area.
        gradient=Image.new("L",(w,1))
        def shade(d):
            x=max(0,min(1,(d-.3)/.48))
            return round(224-216*x*x*(3-2*x)+31*max(0,1-d/.14))
        gradient.putdata([shade(x/w if mode=="left" else 1-x/w) for x in range(w)])
        img=Image.composite(Image.new("RGB",img.size,"#000000"),img,gradient.resize(img.size))
    if mode == "panel":
        # Sample the visible perimeter after the final crop. Use a hairline
        # only when >= 30% of a side is close to the surrounding paper.
        panel = opts["panel"]
        bg = ImageColor.getrgb(panel["paper"])
        radius = min(panel["radius"], w//2, h//2)
        def faint(length, pixel):
            samples = range(radius, length-radius, max(1, length//120))
            close = sum(max(abs(a-b) for a,b in zip(pixel(i), bg)) <= 32 for i in samples)
            return close >= max(1, .30*len(samples))
        edge = (any(faint(w, lambda x: img.getpixel((x,y))) for y in (0,h-1)) or
                any(faint(h, lambda y: img.getpixel((x,y))) for x in (0,w-1)))
        stroke = int((edge or panel.get("force",False)) and panel["outline"] > 0)
        # Threefold antialiasing at the target slide size, including the stroke.
        def rounded(inset):
            mask = Image.new("L", (3*w, 3*h))
            n = inset*3
            ImageDraw.Draw(mask).rounded_rectangle((n,n,3*w-1-n,3*h-1-n),
                                                   radius=max(0,3*radius-n), fill=255)
            return mask.resize((w,h),Image.Resampling.LANCZOS)
        if stroke:
            img = Image.composite(img, Image.new("RGB", img.size, panel["stroke"]), rounded(1))
        img.putalpha(rounded(0))
        sys.stdout.buffer.write(bytes([stroke]))
    if img.mode=="RGBA":
        img.save(sys.stdout.buffer,"PNG",compress_level=3)
    else:
        img.save(sys.stdout.buffer,"JPEG",quality=94,optimize=True)
