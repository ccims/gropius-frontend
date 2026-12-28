import { safeHttpUrl } from "@/util/sync/safeUrl";

/** How the file of an artefact is shown */
export interface ArtefactAddress {
    /** Name of the file, the whole address if it is of an unknown kind */
    name: string;
    /** Like `:3-7`, empty if the artefact stands for the whole file */
    lines: string;
    /** Folder of the file, empty if there is none */
    folder: string;
    /** Path with the lines, or the address if it is not one of a file */
    full: string;
    /** Only for addresses that may be opened in the browser */
    url?: string;
    /** `path:line`, as understood by editors. Only for files */
    editorPath?: string;
}

/**
 * Prepares an artefact to be shown. The VS Code extension stores `gropius-file://<component id>/<path>`, older versions
 * of it `file://<absolute path>`.
 */
export function parseArtefactAddress(artefact: {
    file: string;
    from?: number | null;
    to?: number | null;
}): ArtefactAddress {
    const { file } = artefact;
    const lines = formatLines(artefact.from, artefact.to);
    const url = safeHttpUrl(file);
    if (url != undefined) {
        const { host, pathname } = new URL(url);
        const segments = [host, ...decodedSegments(pathname)];
        return { name: segments.at(-1)!, lines, folder: segments.slice(0, -1).join("/"), full: file + lines, url };
    }
    // not URL: browsers disagree about the host of unknown schemes
    const [, scheme, host, pathname] = /^(gropius-file|file):(?:\/\/([^/?#]*))?([^?#]*)/i.exec(file) ?? [];
    const segments = decodedSegments(pathname ?? "");
    if (segments.length == 0) {
        return { name: file, lines, folder: "", full: file + lines };
    }
    const root = scheme.toLowerCase() == "file" ? rootOf(host, segments[0]) : "";
    const path = root + segments.join("/");
    return {
        name: segments.at(-1)!,
        lines,
        folder: root + segments.slice(0, -1).join("/"),
        full: path + lines,
        editorPath: artefact.from == undefined ? path : `${path}:${artefact.from}`
    };
}

/**
 * @returns a regular expression for the backend that matches the addresses whose path contains all words.
 * The scheme and the component id of an address are not searched.
 */
export function artefactSearchPattern(search: string): string {
    const words = search.split(/\s+/).filter((word) => word != "");
    if (words.length == 0) {
        return ".*";
    }
    const conditions = words.map((word) => `(?=.*${[...word].map(characterPattern).join("")})`);
    return `(?i)(gropius-file://[^/]*/|file:|https?:)${conditions.join("")}.*`;
}

/** Characters can be encoded in an address, and the ignored case does not help if they are */
function characterPattern(character: string): string {
    const variants = [character];
    if (character != "/" && encodeURIComponent(character) != character) {
        variants.push(...[character.toLowerCase(), character.toUpperCase()].map(encodeURIComponent));
    }
    const escaped = [...new Set(variants)].map((variant) => variant.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&"));
    return escaped.length == 1 ? escaped[0] : `(${escaped.join("|")})`;
}

function formatLines(from: number | null | undefined, to: number | null | undefined): string {
    if (from == undefined) {
        return "";
    }
    return to != undefined && to > from ? `:${from}-${to}` : `:${from}`;
}

function rootOf(host: string | undefined, firstSegment: string): string {
    if (host) {
        return `//${host}/`;
    }
    return /^[a-z]:$/i.test(firstSegment) ? "" : "/";
}

function decodedSegments(pathname: string): string[] {
    return pathname
        .split("/")
        .filter((segment) => segment != "")
        .map(decodeSegment);
}

/** Broken encodings and characters one cannot see (line breaks, changes of the writing direction) stay encoded */
function decodeSegment(segment: string): string {
    try {
        const decoded = decodeURIComponent(segment);
        return /[\p{C}\p{Zl}\p{Zp}]/u.test(decoded) ? segment : decoded;
    } catch {
        return segment;
    }
}
