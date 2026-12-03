/**
 * FileGuard — SHA-256 hashing via the Web Crypto API.
 */

/**
 * Convert an ArrayBuffer digest to a lowercase hex string.
 *
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * Hash a file with SHA-256, entirely in the browser.
 *
 * The whole file is read into memory with `arrayBuffer()`, as specified for
 * FileGuard. Callers should warn before hashing very large files.
 *
 * @param {File | Blob} file
 * @returns {Promise<string>} Lowercase 64-character hex digest.
 * @throws {Error} When the file cannot be read or Web Crypto is unavailable.
 */
export async function hashFile(file) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new TypeError('hashFile expects a File or Blob.');
  }

  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'SHA-256 hashing is unavailable. Open FileGuard on localhost or over HTTPS.',
    );
  }

  const data = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', data);

  return toHex(digest);
}