import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { ZodError } from "zod";
import { HttpError } from "../http-error.ts";

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "not_found" });
};

function toHttpError(error: any): HttpError | null {
  if (error instanceof HttpError) return error;
  if (error instanceof ZodError) {
    const fields = Object.fromEntries(
      error.issues.map((issue) => [issue.path.join("."), issue.message]),
    );
    return new HttpError(400, "invalid", fields);
  }
  if (error instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(
      Object.values(error.errors).map((item) => [item.path, item.message]),
    );
    return new HttpError(400, "invalid", fields);
  }
  if (error instanceof multer.MulterError) {
    return error.code === "LIMIT_FILE_SIZE"
      ? new HttpError(413, "file_too_large")
      : new HttpError(400, "invalid");
  }
  if (error?.code === 11000) return new HttpError(409, "duplicate");
  if (error?.status >= 400 && error?.status < 500) return new HttpError(error.status, "bad_request");
  return null;
}

/** अंदर की गड़बड़ी server के log में रहती है, बाहर सिर्फ़ छोटा code जाता है। */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const known = toHttpError(error);
  if (!known) console.error(error);
  res
    .status(known?.status ?? 500)
    .json({ error: known?.code ?? "server_error", fields: known?.fields });
};
