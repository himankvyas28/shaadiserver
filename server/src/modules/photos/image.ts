import sharp from "sharp";
import { HttpError } from "../../http-error.ts";

const escapeXml = (text: string) =>
  text.replace(/[<>&'"]/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * दूसरे सदस्य को दिखाने वाली फ़ोटो पर उसी देखने वाले का सदस्य नंबर तिरछा छपता है,
 * ताकि screenshot बाहर जाए तो पता चले किसने लिया। blur: वेब पर रिक्वेस्ट स्वीकार होने से पहले।
 */
export async function watermark(input: Buffer, label: string, blur = false): Promise<Buffer> {
  const image = sharp(input);
  const { width = 800, height = 1000 } = await image.metadata();
  const size = Math.max(18, Math.round(width / 22));
  const text = escapeXml(label);
  const rows = Array.from({ length: 7 }, (_, row) => {
    const y = Math.round(((row + 0.5) * height) / 7);
    const x = row % 2 ? width * 0.08 : width * 0.3;
    return `<text x="${x}" y="${y}">${text}</text>`;
  }).join("");
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <g font-family="sans-serif" font-size="${size}" font-weight="700" fill="#ffffff" fill-opacity="0.32"
         stroke="#000000" stroke-opacity="0.18" stroke-width="1" transform="rotate(-24 ${width / 2} ${height / 2})">${rows}</g>
    </svg>`,
  );
  const base = blur ? image.blur(14) : image;
  return base.composite([{ input: svg }]).jpeg({ quality: 80 }).toBuffer();
}

/**
 * आई हुई फ़ाइल को कभी जैसा का तैसा नहीं रखते: नई JPEG बनती है, लंबी भुजा 1080px तक,
 * और EXIF (GPS location समेत) हट जाती है।
 */
export async function toSafeJpeg(input: Buffer): Promise<Buffer> {
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000 });
    const { format } = await image.metadata();
    if (format !== "jpeg" && format !== "png" && format !== "webp") {
      throw new HttpError(415, "bad_image");
    }
    return await image
      .autoOrient()
      .resize({ width: 1080, height: 1080, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82 })
      .toBuffer();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "bad_image");
  }
}
