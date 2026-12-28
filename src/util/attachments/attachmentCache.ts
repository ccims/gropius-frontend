/**
 * Images of attachments in memory, by id. Every image is loaded once however often it is shown, and stays for a while after
 * it was shown last, because the editor renders its preview again while typing. Knows nothing of the page or the server.
 */
import { AttachmentError } from "./attachmentError";

export interface AttachmentCacheOptions {
    load: (id: string) => Promise<Blob>;
    /** Loads at the same time. Browsers allow six requests per server, and other requests must not have to wait */
    parallel: number;
    /** How long an image that is no longer shown is kept */
    idleMs: number;
    /** The same for a failure */
    idleErrorMs: number;
    /** Most bytes of images that are no longer shown */
    maxIdleBytes: number;
    createUrl?: (blob: Blob) => string;
    revokeUrl?: (url: string) => void;
}

/** The current state of one image; neither `url` nor `error`: it is being loaded */
export interface AttachmentImage {
    readonly url?: string;
    readonly error?: AttachmentError;
}

export interface AttachmentImageHandle {
    readonly image: AttachmentImage;
    /** Loads the image again if that failed */
    retry(): void;
    release(): void;
}

/** What the server says about an image that was removed */
const removedError = new AttachmentError("NO_CONTENT", { state: "REMOVED" });

interface Entry {
    readonly id: string;
    image: AttachmentImage;
    bytes: number;
    readonly users: Set<() => void>;
    timer?: ReturnType<typeof setTimeout>;
}

export class AttachmentCache {
    /** In the order in which they were last used */
    private readonly entries = new Map<string, Entry>();
    private readonly waiting: Entry[] = [];
    private readonly removed = new Set<string>();
    private loading = 0;
    private readonly createUrl: (blob: Blob) => string;
    private readonly revokeUrl: (url: string) => void;

    constructor(private readonly options: AttachmentCacheOptions) {
        this.createUrl = options.createUrl ?? ((blob) => URL.createObjectURL(blob));
        this.revokeUrl = options.revokeUrl ?? ((url) => URL.revokeObjectURL(url));
    }

    /** Whether the image can be shown without waiting */
    has(id: string): boolean {
        return this.entries.get(id)?.image.url != undefined;
    }

    /**
     * Uses an image until `release`. Its address stays valid until then.
     *
     * @param onChange called when the state changes, not for the state at the time of this call
     */
    acquire(id: string, onChange: () => void): AttachmentImageHandle {
        const entry = this.entries.get(id) ?? { id, image: {}, bytes: 0, users: new Set() };
        if (!this.entries.has(id)) {
            this.entries.set(id, entry);
            if (this.removed.has(id)) {
                entry.image = { error: removedError };
            } else {
                this.enqueue(entry);
            }
        }
        clearTimeout(entry.timer);
        // one function per user, the same callback may be used twice
        const user = () => onChange();
        entry.users.add(user);
        return {
            get image() {
                return entry.image;
            },
            retry: () => {
                if (entry.image.error != undefined && entry.users.has(user) && !this.removed.has(id)) {
                    this.change(entry, {});
                    this.enqueue(entry);
                }
            },
            release: () => {
                if (entry.users.delete(user) && entry.users.size == 0) {
                    this.keepIdle(entry);
                }
            }
        };
    }

    /** Replaces an image that was loaded: the server does not have it any more */
    fail(id: string, error: AttachmentError): void {
        const entry = this.entries.get(id);
        const url = entry?.image.url;
        if (entry == undefined || url == undefined) {
            return;
        }
        if (entry.users.size == 0) {
            this.drop(entry);
            return;
        }
        entry.bytes = 0;
        this.change(entry, { error });
        this.revokeUrl(url);
    }

    /** Somebody has just removed the image for good: it is not shown any more, even if it is still being loaded */
    remove(id: string): void {
        this.removed.add(id);
        const entry = this.entries.get(id);
        if (entry == undefined) {
            return;
        }
        const position = this.waiting.indexOf(entry);
        if (position >= 0) {
            this.waiting.splice(position, 1);
        }
        const url = entry.image.url;
        entry.bytes = 0;
        this.change(entry, { error: removedError });
        if (url != undefined) {
            this.revokeUrl(url);
        }
    }

    private keepIdle(entry: Entry): void {
        const position = this.waiting.indexOf(entry);
        if (position >= 0) {
            // not even started, and nobody wants it any more
            this.waiting.splice(position, 1);
            this.entries.delete(entry.id);
            return;
        }
        this.entries.delete(entry.id);
        this.entries.set(entry.id, entry);
        clearTimeout(entry.timer);
        if (entry.image.url == undefined && entry.image.error == undefined) {
            // still loading, `run` comes back here
            return;
        }
        const { idleMs, idleErrorMs, maxIdleBytes } = this.options;
        entry.timer = setTimeout(() => this.drop(entry), entry.image.error != undefined ? idleErrorMs : idleMs);
        const unused = [...this.entries.values()].filter((other) => other.users.size == 0);
        let bytes = unused.reduce((sum, other) => sum + other.bytes, 0);
        for (const other of unused) {
            if (bytes <= maxIdleBytes) {
                break;
            }
            if (other.bytes > 0) {
                bytes -= other.bytes;
                this.drop(other);
            }
        }
    }

    private drop(entry: Entry): void {
        clearTimeout(entry.timer);
        this.entries.delete(entry.id);
        if (entry.image.url != undefined) {
            this.revokeUrl(entry.image.url);
        }
    }

    private change(entry: Entry, image: AttachmentImage): void {
        entry.image = image;
        for (const user of [...entry.users]) {
            user();
        }
    }

    private enqueue(entry: Entry): void {
        this.waiting.push(entry);
        this.next();
    }

    private next(): void {
        while (this.loading < this.options.parallel && this.waiting.length > 0) {
            const entry = this.waiting.shift()!;
            this.loading++;
            this.run(entry).finally(() => {
                this.loading--;
                this.next();
            });
        }
    }

    private async run(entry: Entry): Promise<void> {
        let image: AttachmentImage;
        try {
            const blob = await this.options.load(entry.id);
            if (this.removed.has(entry.id)) {
                image = { error: removedError };
            } else {
                image = { url: this.createUrl(blob) };
                entry.bytes = blob.size;
            }
        } catch (error) {
            image = { error: error instanceof AttachmentError ? error : new AttachmentError("UNKNOWN") };
        }
        this.change(entry, image);
        if (entry.users.size == 0) {
            this.keepIdle(entry);
        }
    }
}
