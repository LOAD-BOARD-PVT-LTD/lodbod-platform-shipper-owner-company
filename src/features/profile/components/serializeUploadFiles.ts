import type { UploadFile } from "antd/es/upload/interface";

export interface UploadedDocumentRef {
  uid: string;
  name: string;
  fileUrl?: string;
  mediaId?: unknown;
  response?: unknown;
}

export function serializeUploadFiles(files: UploadFile[]): UploadedDocumentRef[] {
  return files
    .filter((f) => f.status !== "error")
    .map((f) => {
      const resp = (f.response ?? {}) as Record<string, unknown>;
      return {
        uid: f.uid,
        name: f.name,
        fileUrl:
          (typeof resp.fileUrl === "string" ? resp.fileUrl : undefined) ??
          (typeof resp.path === "string" ? resp.path : undefined) ??
          f.url,
        mediaId: resp.mediaId ?? resp.id,
        response: f.response,
      };
    });
}
