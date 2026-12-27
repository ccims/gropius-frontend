/** Requests to the attachment endpoints of the backend. The access token is only ever sent in the header */
import axios from "axios";
import { Mutex } from "async-mutex";
import { useAppStore } from "@/store/app";
import { AttachmentError, attachmentErrorOf, displayedTypes } from "./attachmentError";
import { isAttachmentId } from "./attachmentReference";

/** Always an address of this server, whatever a text says: the id is the only part that varies */
function endpoint(id?: string): string {
    if (id != undefined && !isAttachmentId(id)) {
        throw new Error("Not an attachment id");
    }
    return new URL(id == undefined ? "/api/attachments" : `/api/attachments/${id}`, window.location.origin).toString();
}

const renewLock = new Mutex();
/** A token that was refused although it was new: the server refuses all of them, renewing it would go on forever */
let refusedNewToken: string | undefined;

/** A new token after the server refused the given one, undefined if there is none */
async function renewToken(refused: string): Promise<string | undefined> {
    const store = useAppStore();
    return await renewLock.runExclusive(async () => {
        if (store.accessToken === refused) {
            if (refused === refusedNewToken) {
                return undefined;
            }
            await store.forceTokenRefresh();
        }
        const token = await store.getAccessToken();
        // still the same one if the login service could not be reached
        return token === refused ? undefined : token;
    });
}

/**
 * Runs a request with the access token, and once more with a new one if the token was refused.
 * `getAccessToken` already renews a token before it expires, this is for one the server refuses earlier.
 */
async function withToken<T>(request: (authorization: string) => Promise<T>): Promise<T> {
    const token = await useAppStore().getAccessToken();
    if (!token) {
        throw new AttachmentError("UNAUTHENTICATED");
    }
    try {
        return await request(`Bearer ${token}`);
    } catch (error) {
        if (!(error instanceof AttachmentError) || error.code !== "UNAUTHENTICATED") {
            throw error;
        }
        const renewed = await renewToken(token);
        if (!renewed) {
            throw error;
        }
        try {
            return await request(`Bearer ${renewed}`);
        } catch (secondError) {
            if (secondError instanceof AttachmentError && secondError.code === "UNAUTHENTICATED") {
                refusedNewToken = renewed;
            }
            throw secondError;
        }
    }
}

/** How long a request waits in total while there are too many at the same time. Limits per hour take longer */
const maxBusyMs = 60_000;

/** Runs a request again after a short `Retry-After` */
async function whenNotBusy<T>(request: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const giveUpAt = Date.now() + maxBusyMs;
    for (;;) {
        try {
            return await request();
        } catch (error) {
            const seconds =
                error instanceof AttachmentError && error.code === "TOO_MANY_UPLOADS"
                    ? error.details.retryAfterSeconds
                    : undefined;
            // not all at the same moment again
            const delay = seconds != undefined ? Math.max(seconds, 1) * 1000 * (1 + Math.random()) : Infinity;
            if (Date.now() + delay > giveUpAt || signal?.aborted) {
                throw error;
            }
            await new Promise<void>((resolve) => {
                const done = () => {
                    clearTimeout(timer);
                    signal?.removeEventListener("abort", done);
                    resolve();
                };
                const timer = setTimeout(done, delay);
                signal?.addEventListener("abort", done);
            });
            signal?.throwIfAborted();
        }
    }
}

/** The bytes of an image. Fails with an `AttachmentError` */
export async function downloadAttachment(id: string): Promise<Blob> {
    const url = endpoint(id);
    const load = async (authorization: string) => {
        let response: Response;
        try {
            // no redirects: the token must not get anywhere else
            response = await fetch(url, { headers: { Authorization: authorization }, redirect: "error" });
        } catch {
            throw new AttachmentError("NETWORK");
        }
        if (!response.ok) {
            const body: unknown = await response.json().catch(() => undefined);
            throw attachmentErrorOf(response.status, body, response.headers.get("Retry-After"));
        }
        const type = (response.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
        if (!displayedTypes.includes(type)) {
            await response.body?.cancel();
            throw new AttachmentError("TYPE_NOT_ALLOWED");
        }
        try {
            return new Blob([await response.arrayBuffer()], { type });
        } catch {
            throw new AttachmentError("NETWORK");
        }
    };
    return await whenNotBusy(() => withToken(load));
}

/**
 * Uploads a file. Fails with an `AttachmentError`.
 *
 * @param onProgress called with 0 to 1; at 1 the server is still working on the file
 * @returns the id of the attachment, null if the upload was cancelled
 */
export async function uploadAttachment(
    file: File,
    onProgress: (fraction: number) => void,
    signal: AbortSignal
): Promise<string | null> {
    try {
        const send = async (authorization: string) => {
            const form = new FormData();
            form.append("file", file, file.name);
            // not fetch, which does not report the progress of an upload
            const response = await axios.post(endpoint(), form, {
                headers: { Authorization: authorization },
                signal,
                validateStatus: () => true,
                onUploadProgress: (event) => onProgress(event.total ? event.loaded / event.total : 0)
            });
            if (response.status < 200 || response.status >= 300) {
                throw attachmentErrorOf(response.status, response.data, response.headers["retry-after"]);
            }
            const id: unknown = response.data?.id;
            if (typeof id !== "string" || !isAttachmentId(id)) {
                throw new AttachmentError("UNKNOWN");
            }
            return id;
        };
        return await whenNotBusy(() => withToken(send), signal);
    } catch (error) {
        if (signal.aborted) {
            return null;
        }
        throw error instanceof AttachmentError ? error : new AttachmentError("NETWORK");
    }
}
