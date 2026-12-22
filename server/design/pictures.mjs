import { frame } from "./curator.mjs";
import { independent, foreground } from "./policy.mjs";

// Generated loupes and cutouts carry alpha. Opaque PNGs are photos too.
function rectangularPhoto(e) {
  if (!independent(e)) return false;
  if (!e.src.startsWith("data:image/png;")) return true;
  const bytes = Buffer.from(e.src.split(",")[1], "base64");
  return ![4, 6].includes(bytes[25]) && !bytes.includes("tRNS");
}

// A mask belongs to the individual photo, so the same pixels are used by
// Canvas and PowerPoint. Leave cutouts, circular details and edge fills alone.
export async function stylePictures(slide, policy, direction) {
  if (policy.reference && !policy.customRadius && !policy.forceOutline) return;
  const pictures = slide.elements.filter(rectangularPhoto);
  if (!pictures.length) return;
  direction.pictures = await Promise.all(
    pictures.map(async (e) => {
      const bg = slide.background.color;
      const meta = { id: e.id, radius: policy.radius, outline: 0 };
      const width = Math.floor(e.width),
        height = Math.floor(e.height);
      const photo = await frame(
        { bytes: Buffer.from(e.src.split(",")[1], "base64") },
        width,
        height,
        [0, 0, 1, 1],
        "panel",
        null,
        {
          radius: policy.radius,
          paper: bg,
          outline: policy.outline,
          force: policy.forceOutline,
          stroke: foreground(bg),
        },
      );
      if (!photo) return { ...meta, radius: 0, failed: true };
      e.x += (e.width - width) / 2;
      e.y += (e.height - height) / 2;
      e.width = width;
      e.height = height;
      e.src = "data:image/png;base64," + photo.bytes.toString("base64");
      return {
        ...meta,
        outline: photo.outline,
        stroke: photo.outline ? foreground(bg) : null,
      };
    }),
  );
}
