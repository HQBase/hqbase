import { AppError } from "../../lib/errors";

// Cloudflare Email Service accepts at most 25 MiB for the whole message after encoding.
export const maxEncodedMessageBytes = 25 * 1024 * 1024;
// Room for the message headers, the MIME boundaries, and the headers of each part.
const headerReserveBytes = 64 * 1024;
const partHeaderBytes = 512;

// MIME sends attachments as base64 with a line break after every 76 characters.
export function base64MimeBytes(bytes: number): number {
  const encoded = Math.ceil(bytes / 3) * 4;
  return encoded + Math.ceil(encoded / 76) * 2;
}

// The estimate assumes base64 for every part, so it is never smaller than the real message.
export function estimatedMessageBytes(
  email: { text?: string | undefined; html?: string | undefined },
  attachmentBytes: readonly number[]
): number {
  const encoder = new TextEncoder();
  const parts = [email.text, email.html]
    .filter((body): body is string => Boolean(body))
    .map((body) => encoder.encode(body).byteLength)
    .concat(attachmentBytes);
  return parts.reduce(
    (total, bytes) => total + base64MimeBytes(bytes) + partHeaderBytes,
    headerReserveBytes
  );
}

// Refuse a message that Cloudflare would refuse, before HQBase stages it or reserves a send.
export function requireSendableMessageSize(
  email: { text?: string | undefined; html?: string | undefined },
  attachments: readonly { sizeBytes: number }[]
): void {
  const bytes = estimatedMessageBytes(
    email,
    attachments.map((attachment) => attachment.sizeBytes)
  );
  if (bytes <= maxEncodedMessageBytes) return;
  throw new AppError(
    "ATTACHMENTS_TOO_LARGE",
    "This message is too large to send. Cloudflare accepts at most 25 MiB for the whole message, and attachments grow by about one third when they are sent. Keep attachments under about 18 MiB in total.",
    413
  );
}
