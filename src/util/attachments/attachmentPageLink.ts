import { attachmentPagePath } from "./attachmentMarkdown";

/** Leads from an enlarged image to its page, where it can be removed. Only there while the image is enlarged */
export class AttachmentPageLink {
    private link?: HTMLElement;

    constructor(img: HTMLImageElement, id: string) {
        img.addEventListener("medium-zoom:open", () => this.show(id));
        img.addEventListener("medium-zoom:close", () => this.hide());
    }

    hide(): void {
        this.link?.remove();
        this.link = undefined;
    }

    private show(id: string): void {
        this.hide();
        const path = attachmentPagePath(id);
        if (window.location.pathname === path) {
            return;
        }
        const link = document.createElement("a");
        link.className = "attachment-page-link";
        link.href = path;
        // a text that is being edited stays open
        link.target = "_blank";
        link.rel = "noopener";
        link.title = "Open the page of this image";
        link.ariaLabel = link.title;
        const icon = document.createElement("i");
        icon.className = "mdi mdi-open-in-new";
        icon.ariaHidden = "true";
        link.append(icon);
        document.body.append(link);
        this.link = link;
    }
}
