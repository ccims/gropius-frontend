/** Shows the images of attachments in rendered Markdown, see `attachmentMarkdown.ts` for what is rendered */
import { onBeforeUnmount, onMounted, type Ref } from "vue";
import { safeHttpUrl } from "@/util/sync/safeUrl";
import { AttachmentCache, type AttachmentImageHandle } from "./attachmentCache";
import { downloadAttachment } from "./attachmentClient";
import { AttachmentError, displayProblem } from "./attachmentError";
import { AttachmentPageLink } from "./attachmentPageLink";
import { isAttachmentId } from "./attachmentReference";

/** One for the whole app, so that an image shown in several places is loaded once */
export const attachmentCache = new AttachmentCache({
    load: downloadAttachment,
    parallel: 4,
    // not longer: afterwards the server is asked again whether the image is still there and may be seen
    idleMs: 60 * 1000,
    idleErrorMs: 10 * 1000,
    maxIdleBytes: 100 * 1024 * 1024
});

const removals = new BroadcastChannel("gropius-removed-attachments");
removals.onmessage = ({ data }) => attachmentCache.remove(String(data));

/** The user has removed the image: no open tab of this browser shows it any more */
export function forgetRemovedAttachment(id: string): void {
    attachmentCache.remove(id);
    removals.postMessage(id);
}

/** One `<img data-attachment>`. A problem is shown by an element in its place, so the number of elements never changes */
class ShownImage {
    private handle?: AttachmentImageHandle;
    private problem?: HTMLElement;
    private readonly pageLink: AttachmentPageLink;

    constructor(
        readonly img: HTMLImageElement,
        private readonly id: string
    ) {
        img.dataset.attachmentState = "loading";
        this.pageLink = new AttachmentPageLink(img, id);
    }

    get element(): HTMLElement {
        return this.problem ?? this.img;
    }

    load(): void {
        if (this.handle == undefined) {
            this.handle = attachmentCache.acquire(this.id, () => this.update());
            this.update();
        }
    }

    release(): void {
        this.handle?.release();
        this.handle = undefined;
        this.pageLink.hide();
    }

    private update(): void {
        const image = this.handle?.image;
        if (image?.error != undefined) {
            this.showProblem(image.error);
            return;
        }
        this.problem?.replaceWith(this.img);
        this.problem = undefined;
        this.img.dataset.attachmentState = image?.url != undefined ? "loaded" : "loading";
        if (image?.url != undefined) {
            this.img.onerror = () => this.showProblem(new AttachmentError("TYPE_NOT_ALLOWED"));
            // together with the text when the preview is rendered again
            this.img.decoding = "sync";
            this.img.src = image.url;
        }
    }

    private showProblem(error: AttachmentError): void {
        const problem = displayProblem(error);
        const element = document.createElement("span");
        element.className = "attachment-problem";
        const icon = document.createElement("i");
        icon.className = "mdi mdi-image-off-outline";
        icon.ariaHidden = "true";
        const text = document.createElement("span");
        text.textContent = this.img.alt ? `${problem.text} (${this.img.alt})` : problem.text;
        element.append(icon, text);
        if (problem.retry) {
            const retry = document.createElement("button");
            retry.type = "button";
            retry.textContent = "Try again";
            retry.addEventListener("click", (event) => {
                // the image may be inside a link
                event.preventDefault();
                event.stopPropagation();
                this.handle?.retry();
            });
            element.append(retry);
        }
        const sourceUrl = safeHttpUrl(problem.sourceUrl);
        if (sourceUrl != undefined && this.element.closest("a") == null) {
            const link = document.createElement("a");
            link.href = sourceUrl;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "Open at its source";
            element.append(link);
        }
        this.element.replaceWith(element);
        this.problem = element;
    }
}

/** Loads the images in the container when they come near the visible area, also those that are rendered later */
export function useAttachmentImages(container: Ref<HTMLElement | undefined>): void {
    const shown = new Map<HTMLImageElement, ShownImage>();
    let mutations: MutationObserver | undefined;
    let visibility: IntersectionObserver | undefined;

    /** Runs before the next paint after a change, so an image that is in memory does not flicker */
    function update() {
        const gone = [...shown.values()].filter((image) => !container.value?.contains(image.element));
        const images = container.value?.querySelectorAll<HTMLImageElement>("img[data-attachment]") ?? [];
        for (const img of Array.from(images)) {
            const id = img.dataset.attachment!;
            if (shown.has(img) || !isAttachmentId(id)) {
                continue;
            }
            const image = new ShownImage(img, id);
            shown.set(img, image);
            if (attachmentCache.has(id)) {
                image.load();
            } else {
                visibility!.observe(img);
            }
        }
        // after the new ones, so that an image that was only rendered again stays in use
        for (const image of gone) {
            visibility!.unobserve(image.img);
            shown.delete(image.img);
            image.release();
        }
    }

    onMounted(() => {
        visibility = new IntersectionObserver(
            (entries) => {
                for (const { target, isIntersecting } of entries) {
                    if (isIntersecting) {
                        visibility!.unobserve(target);
                        shown.get(target as HTMLImageElement)?.load();
                    }
                }
            },
            { rootMargin: "300px" }
        );
        mutations = new MutationObserver(update);
        mutations.observe(container.value!, { childList: true, subtree: true });
        update();
    });

    onBeforeUnmount(() => {
        mutations?.disconnect();
        visibility?.disconnect();
        shown.forEach((image) => image.release());
        shown.clear();
    });
}
