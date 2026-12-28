/** Errors of the attachment endpoints (code and HTTP status as in the contract) and what users are told about them */

export type AttachmentErrorCode =
    | "UNAUTHENTICATED"
    | "NOT_FOUND"
    | "NO_CONTENT"
    | "INVALID_UPLOAD"
    | "TOO_LARGE"
    | "TYPE_NOT_ALLOWED"
    /** Also for downloads */
    | "TOO_MANY_UPLOADS"
    /** The storage is full */
    | "QUOTA"
    | "STORAGE_UNAVAILABLE"
    /** No answer at all */
    | "NETWORK"
    /** A proxy answered, because the backend did not, or not in time, e.g. as its storage hangs */
    | "NO_ANSWER"
    /** An answer that is not part of the contract, e.g. from a proxy or an older backend */
    | "UNKNOWN";

const codeByStatus: Record<number, AttachmentErrorCode> = {
    400: "INVALID_UPLOAD",
    401: "UNAUTHENTICATED",
    404: "NOT_FOUND",
    409: "NO_CONTENT",
    413: "TOO_LARGE",
    415: "TYPE_NOT_ALLOWED",
    429: "TOO_MANY_UPLOADS",
    502: "NO_ANSWER",
    503: "STORAGE_UNAVAILABLE",
    504: "NO_ANSWER",
    507: "QUOTA"
};
const knownCodes = new Set<string>(Object.values(codeByStatus).filter((code) => code !== "NO_ANSWER"));

export interface AttachmentErrorDetails {
    /** Only for NO_CONTENT */
    state?: string;
    /** Only for NO_CONTENT */
    reason?: string;
    /** Only for NO_CONTENT: address at the tracker, not checked */
    sourceUrl?: string;
    /** Only for TOO_MANY_UPLOADS */
    retryAfterSeconds?: number;
}

export class AttachmentError extends Error {
    constructor(
        readonly code: AttachmentErrorCode,
        readonly details: AttachmentErrorDetails = {}
    ) {
        super(code);
        this.name = "AttachmentError";
    }
}

/**
 * Reads the answer to a refused request. The body decides; without one that can be read (nginx) it is the status.
 */
export function attachmentErrorOf(status: number, body: unknown, retryAfter?: string | null): AttachmentError {
    const json = (typeof body === "object" && body != null ? body : {}) as Record<string, unknown>;
    const text = (key: string) => (typeof json[key] === "string" ? (json[key] as string) : undefined);
    const bodyCode = text("code");
    const code =
        bodyCode != undefined && knownCodes.has(bodyCode)
            ? (bodyCode as AttachmentErrorCode)
            : (codeByStatus[status] ?? "UNKNOWN");
    const seconds = Number(retryAfter || NaN);
    return new AttachmentError(code, {
        state: text("state"),
        reason: text("reason"),
        sourceUrl: text("sourceUrl"),
        retryAfterSeconds: Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined
    });
}

export interface AttachmentLimits {
    maxBytes: number;
    contentTypes: string[];
}

export function formatBytes(bytes: number): string {
    const format = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
    return bytes >= 1024 * 1024 ? `${format(bytes / 1024 / 1024)} MB` : `${format(Math.max(bytes / 1024, 0.1))} KB`;
}

function formatTypes(types: string[]): string {
    const names = types.map((type) => (type === "image/webp" ? "WebP" : type.replace(/^image\//, "").toUpperCase()));
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join();
}

/** Why files were not uploaded, as a sentence for the user */
export function uploadErrorMessage(names: string[], error: AttachmentError, limits: AttachmentLimits | null): string {
    const what = names.length == 1 ? `"${names[0]}" was not uploaded: ` : `${names.length} files were not uploaded: `;
    switch (error.code) {
        case "UNAUTHENTICATED":
            return what + "you are no longer logged in. Copy your text, then reload the page to log in again.";
        case "INVALID_UPLOAD":
            return what + "the file is empty or damaged.";
        case "TOO_LARGE":
            return (
                what +
                (limits != null
                    ? `images may have at most ${formatBytes(limits.maxBytes)}.`
                    : "the image is too large for this server.")
            );
        case "TYPE_NOT_ALLOWED":
            return `${what}only ${formatTypes(limits?.contentTypes ?? displayedTypes)} images are allowed.`;
        case "TOO_MANY_UPLOADS": {
            const minutes = Math.ceil((error.details.retryAfterSeconds ?? 0) / 60);
            const when = minutes > 0 ? `in ${minutes} ${minutes == 1 ? "minute" : "minutes"}` : "later";
            return `${what}you uploaded too many images. Try again ${when}.`;
        }
        case "QUOTA":
            return what + "the image storage of this server is full. Tell an administrator.";
        case "STORAGE_UNAVAILABLE":
            return what + "the image storage is not available. Try again later.";
        case "NETWORK":
            return what + "the server could not be reached. Check your connection and try again.";
        case "NO_ANSWER":
            return what + "the server or its image storage did not answer. Try again later.";
        default:
            return what + "the server did not accept it.";
    }
}

/** The types the browser is allowed to show. Others would be dangerous under a `blob:` address, e.g. HTML or SVG */
export const displayedTypes = ["image/png", "image/jpeg", "image/gif", "image/webp"];

export interface DisplayProblem {
    text: string;
    /** Trying again may help */
    retry: boolean;
    sourceUrl?: string;
}

const missingReasons: Record<string, DisplayProblem> = {
    TOO_LARGE: { text: "Image is too large for Gropius", retry: false },
    TYPE_NOT_ALLOWED: { text: "This type of image cannot be shown", retry: false },
    NOT_FOUND: { text: "Image no longer exists at its source", retry: false },
    NO_ACCESS: { text: "Gropius has no access to this image at its source", retry: false },
    QUOTA: { text: "Image was not stored, a limit was reached", retry: true },
    UNSUPPORTED: { text: "Image cannot be fetched from its source", retry: false },
    UNAVAILABLE: { text: "Image could not be fetched yet", retry: true }
};

/** What is shown in the place of an image that cannot be loaded */
export function displayProblem(error: AttachmentError): DisplayProblem {
    const { state, reason, sourceUrl } = error.details;
    switch (error.code) {
        case "NOT_FOUND":
            return { text: "Image not available. It does not exist, or you may not see it", retry: false };
        case "NO_CONTENT":
            if (state === "REMOVED") {
                return { text: "Image was removed", retry: false, sourceUrl };
            }
            if (state === "MISSING") {
                return { ...(missingReasons[reason ?? ""] ?? { text: "Image is missing", retry: true }), sourceUrl };
            }
            return { text: "Image is not available yet", retry: true, sourceUrl };
        case "TYPE_NOT_ALLOWED":
            return { text: "This type of image cannot be shown", retry: false };
        case "UNAUTHENTICATED":
            return { text: "Log in again to see this image", retry: true };
        case "NETWORK":
            return { text: "Image could not be loaded, the server did not answer", retry: true };
        case "NO_ANSWER":
            return { text: "Image could not be loaded, the server or its image storage did not answer", retry: true };
        case "TOO_MANY_UPLOADS":
            return { text: "Image could not be loaded, too many requests at the moment", retry: true };
        case "STORAGE_UNAVAILABLE":
            return { text: "Image storage is not available at the moment", retry: true };
        default:
            return { text: "Image could not be loaded", retry: true };
    }
}
