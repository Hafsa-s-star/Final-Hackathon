import ImageKit, { toFile } from "@imagekit/nodejs";
import { randomUUID } from "node:crypto";
import path from "node:path";

function createImageKitClient() {
  const { IMAGEKIT_PRIVATE_KEY, IMAGEKIT_URL_ENDPOINT } = process.env;
  if (!IMAGEKIT_PRIVATE_KEY || !IMAGEKIT_URL_ENDPOINT) {
    throw new Error("ImageKit is not configured. Set IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT in Backend/.env.");
  }
  return new ImageKit({
    privateKey: IMAGEKIT_PRIVATE_KEY,
  });
}

export default async function uploadDocument(file) {
  const imagekit = createImageKitClient();
  const extension = path.extname(file.originalname).toLowerCase();
  const fileName = `${randomUUID()}${extension}`;
  const result = await imagekit.files.upload({
    file: await toFile(file.buffer, fileName, { type: file.mimetype }),
    fileName,
    folder: "/sahulat/provider-verification",
    isPrivateFile: true,
    useUniqueFileName: false,
    tags: ["provider-verification"],
  });
  return {
    fileId: result.fileId,
    filePath: result.filePath,
    name: path.basename(file.originalname),
    resourceType: file.mimetype === "application/pdf" ? "raw" : "image",
    format: result.fileType || extension.replace(/^\./, "") || "bin",
  };
}

export function createDocumentDownloadUrl(document) {
  if (!document?.filePath || !document?.fileId) {
    throw new Error("ImageKit verification document metadata is incomplete.");
  }
  return createImageKitClient().helper.buildSrc({
    urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
    src: document.filePath,
    signed: true,
    expiresIn: 60,
  });
}
