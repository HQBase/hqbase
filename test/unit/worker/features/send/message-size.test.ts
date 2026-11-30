import {
  base64MimeBytes,
  estimatedMessageBytes,
  maxEncodedMessageBytes,
  requireSendableMessageSize
} from "@worker/features/send/message-size";
import { describe, expect, it } from "vitest";

const mib = 1024 * 1024;

describe("message size", () => {
  it("counts base64 and its line breaks", () => {
    expect(base64MimeBytes(0)).toBe(0);
    expect(base64MimeBytes(3)).toBe(6);
    expect(base64MimeBytes(57)).toBe(78);
    expect(base64MimeBytes(58)).toBe(84);
  });

  it("counts every body part and file after encoding", () => {
    const small = estimatedMessageBytes({ text: "Hi" }, []);
    const withHtml = estimatedMessageBytes({ text: "Hi", html: "<p>Hi</p>" }, []);
    const withFile = estimatedMessageBytes({ text: "Hi" }, [3 * mib]);
    expect(withHtml).toBeGreaterThan(small);
    expect(withFile - small).toBeGreaterThanOrEqual(base64MimeBytes(3 * mib));
    // Multibyte text counts as UTF-8 bytes, not characters.
    expect(estimatedMessageBytes({ text: "é".repeat(3000) }, [])).toBeGreaterThan(
      estimatedMessageBytes({ text: "e".repeat(3000) }, [])
    );
  });

  it("allows about 18 MiB of files and refuses more", () => {
    expect(() =>
      requireSendableMessageSize({ text: "Hi" }, [{ sizeBytes: 18 * mib }])
    ).not.toThrow();
    expect(estimatedMessageBytes({ text: "Hi" }, [18 * mib])).toBeLessThanOrEqual(
      maxEncodedMessageBytes
    );
    expect(() =>
      requireSendableMessageSize({ text: "Hi" }, [{ sizeBytes: 19 * mib }])
    ).toThrowError(expect.objectContaining({ code: "ATTACHMENTS_TOO_LARGE", status: 413 }));
  });

  it("counts headers at their real size", () => {
    const references = Array.from({ length: 10_000 }, (_, index) => `<m${index}@example.com>`).join(
      " "
    );
    const plain = estimatedMessageBytes({ text: "Hi" }, []);
    const threaded = { text: "Hi", subject: "Re: Plan", headers: { References: references } };
    expect(estimatedMessageBytes(threaded, [])).toBeGreaterThan(plain + references.length);
    // Attachments and bodies are parts, not headers, so they count once.
    const withFiles = { text: "Hi", attachments: [{ content: "x".repeat(1000) }] };
    expect(estimatedMessageBytes(withFiles, [])).toBe(plain);
    // 18 MiB of files fits with a short thread and does not fit with 1 MiB of References.
    const longThread = { text: "Hi", headers: { References: "x".repeat(1024 * 1024) } };
    expect(() =>
      requireSendableMessageSize({ text: "Hi" }, [{ sizeBytes: 18 * mib }])
    ).not.toThrow();
    expect(() => requireSendableMessageSize(longThread, [{ sizeBytes: 18 * mib }])).toThrowError(
      expect.objectContaining({ code: "ATTACHMENTS_TOO_LARGE" })
    );
  });

  it("counts large bodies toward the same limit", () => {
    const html = `<p>${"x".repeat(2 * mib)}</p>`;
    expect(() =>
      requireSendableMessageSize({ text: "Hi", html }, [{ sizeBytes: 17 * mib }])
    ).toThrowError(expect.objectContaining({ code: "ATTACHMENTS_TOO_LARGE" }));
  });
});
