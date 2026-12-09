import path from "node:path";

/**
 * Where uploaded images live on disk. Production points UPLOAD_DIR at a
 * persistent volume (e.g. /data/uploads); development keeps them in
 * public/uploads. Files are served at /uploads/<org>/<file> either way.
 */
export const uploadDir = () => process.env.UPLOAD_DIR || path.join(process.cwd(), "public", "uploads");

/**
 * Private files that are never served publicly (kept print PDFs, exports).
 * Production: DATA_DIR=/data/private on the volume; development: ./.data.
 */
export const privateDir = () => process.env.DATA_DIR || path.join(process.cwd(), ".data");
