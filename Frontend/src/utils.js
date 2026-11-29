export const pct = (p, digits = 1) => `${(p * 100).toFixed(digits)}%`;

export const FRUIT_EMOJI = {
  Banana: "🍌",
  Carrot: "🥕",
  Guava: "🍐",
  "Indian Gooseberry": "🫒",
  Mango: "🥭",
  Tomato: "🍅",
};
export const emojiFor = (variety) => FRUIT_EMOJI[variety] || "🥗";

export const labelText = (label) =>
  label.replace(/_Not_spoiled$/, " · Fresh").replace(/_Spoiled$/, " · Spoiled").replace(/_/g, " ");

// Phone photos are shrunk in the browser before upload (~5 MB -> ~0.4 MB).
// The model only uses 224 px, so nothing is lost. EXIF rotation is applied here too.
const MAX_SIDE = 1600;
export async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = MAX_SIDE / Math.max(bmp.width, bmp.height);
    if (scale >= 1 && file.size < 2.5e6) {
      bmp.close();
      return file;
    }
    const s = Math.min(scale, 1);
    const w = Math.round(bmp.width * s);
    const h = Math.round(bmp.height * s);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.9));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
