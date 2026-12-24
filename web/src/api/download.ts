import { downloadFailureMessage, FALLBACK_MESSAGES } from "../constants/messages";
import { fetchWithAuth, toApiError } from "./client";

async function fetchBlob(url: string, fallbackMessage: string): Promise<Blob> {
  const response = await fetchWithAuth(url);
  if (!response.ok) {
    throw await toApiError(response, fallbackMessage);
  }
  return response.blob();
}

export async function downloadBlob(url: string, filename: string): Promise<void> {
  const blobUrl = URL.createObjectURL(await fetchBlob(url, downloadFailureMessage(filename)));
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(blobUrl);
}

export async function getBlobUrl(url: string): Promise<string> {
  return URL.createObjectURL(await fetchBlob(url, FALLBACK_MESSAGES.PREVIEW_FETCH));
}
