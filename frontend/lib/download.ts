/**
 * Triggers a browser "save file" for bytes already fetched into memory.
 *
 * Used for report downloads, which cannot be a plain link: the access token is
 * held in memory rather than in a cookie, so an ordinary navigation to the
 * download URL would arrive unauthenticated.
 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Deferred rather than immediate: Safari aborts the download if the object
  // URL is revoked before it has finished reading from it.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
