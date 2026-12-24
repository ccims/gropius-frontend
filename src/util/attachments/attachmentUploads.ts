/** Uploading images from an editor */
import { Semaphore } from "async-mutex";
import type { EditorView } from "@codemirror/view";
import { computed, onBeforeUnmount, reactive } from "vue";
import { pushErrorMessage } from "@/util/withErrorMessage";
import { attachmentLimits } from "./attachmentApi";
import { uploadAttachment } from "./attachmentClient";
import { finishUpload, markUpload } from "./attachmentEditor";
import { AttachmentError, uploadErrorMessage } from "./attachmentError";
import { attachmentImageMarkdown } from "./attachmentMarkdown";

export interface Upload {
    id: number;
    name: string;
    /** 0 to 1; at 1 the server is still working on it */
    progress: number;
    cancel(): void;
}

let nextId = 1;
/** Uploads at the same time, of all editors */
const parallel = new Semaphore(3);

/** Failures with the same reason in one message */
function reportFailures(failures: { name: string; error: AttachmentError }[]) {
    for (const code of new Set(failures.map((failure) => failure.error.code))) {
        const group = failures.filter((failure) => failure.error.code === code);
        const names = group.map((failure) => failure.name);
        pushErrorMessage(uploadErrorMessage(names, group[0].error, attachmentLimits.value ?? null));
    }
}

/** The uploads of one editor. They are cancelled when it is closed */
export function useAttachmentUploads() {
    const uploads = reactive(new Map<number, Upload>());

    async function uploadOne(view: EditorView, file: File, id: number, signal: AbortSignal): Promise<void> {
        let text: string | undefined;
        try {
            const limits = attachmentLimits.value;
            if (limits != null && file.size > limits.maxBytes) {
                throw new AttachmentError("TOO_LARGE");
            }
            const attachment = await parallel.runExclusive(async () =>
                signal.aborted
                    ? null
                    : await uploadAttachment(
                          file,
                          (progress) => {
                              const upload = uploads.get(id);
                              if (upload != undefined) {
                                  upload.progress = progress;
                              }
                          },
                          signal
                      )
            );
            if (attachment != null && !signal.aborted) {
                text = attachmentImageMarkdown(attachment, file.name);
            }
        } finally {
            // the text first: whoever waits for the uploads must find it
            finishUpload(view, id, text);
            uploads.delete(id);
        }
    }

    /** Uploads the images and puts them into the text at the position. Reports what goes wrong itself, never fails */
    async function upload(view: EditorView, files: File[], position: number): Promise<void> {
        const failures: { name: string; error: AttachmentError }[] = [];
        const running = files.map((file) => {
            const id = nextId++;
            const name = file.name || "image";
            const controller = new AbortController();
            const cancel = () => {
                controller.abort();
                finishUpload(view, id);
                uploads.delete(id);
            };
            uploads.set(id, { id, name, progress: 0, cancel });
            markUpload(view, id, name, position);
            return uploadOne(view, file, id, controller.signal).catch((error: unknown) => {
                console.error("Failed to upload an image:", error);
                failures.push({
                    name,
                    error: error instanceof AttachmentError ? error : new AttachmentError("UNKNOWN")
                });
            });
        });
        await Promise.all(running);
        reportFailures(failures);
    }

    onBeforeUnmount(() => {
        for (const upload of [...uploads.values()]) {
            upload.cancel();
        }
    });

    return { uploads, uploading: computed(() => uploads.size > 0), upload };
}
