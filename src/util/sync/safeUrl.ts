/**
 * Returns the given URL only if it is an absolute http(s) URL, otherwise undefined.
 * Use before rendering URLs from external issue trackers (sync data) as links,
 * so that e.g. `javascript:` or `data:` URLs are never clickable.
 *
 * @param url the untrusted URL
 * @returns the URL if its scheme is http or https, otherwise undefined
 */
export function safeHttpUrl(url: string | null | undefined): string | undefined {
    if (url == undefined) {
        return undefined;
    }
    try {
        const protocol = new URL(url).protocol;
        return protocol == "http:" || protocol == "https:" ? url : undefined;
    } catch {
        return undefined;
    }
}
