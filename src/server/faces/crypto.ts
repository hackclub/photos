import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

function encryptionKey() {
  const secret = process.env.FACE_DATA_ENCRYPTION_KEY ?? "";
  if (secret.length < 32) {
    throw new Error("FACE_DATA_ENCRYPTION_KEY must be at least 32 characters");
  }
  return createHash("sha256").update(secret).digest();
}

/** `v1:iv:tag:ciphertext` */
export function encryptFaceTemplate(template: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(template, "utf8"), cipher.final()]);
  return [
    "v1",
    ...[iv, cipher.getAuthTag(), data].map((part) =>
      part.toString("base64url"),
    ),
  ].join(":");
}

export function decryptFaceTemplate(encrypted: string) {
  const [version, ...parts] = encrypted.split(":");
  const [iv, tag, data] = parts.map((part) => Buffer.from(part, "base64url"));
  if (version !== "v1" || !iv?.length || !tag?.length || !data?.length) {
    throw new Error("Invalid encrypted face template");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return decipher.update(data, undefined, "utf8") + decipher.final("utf8");
}
