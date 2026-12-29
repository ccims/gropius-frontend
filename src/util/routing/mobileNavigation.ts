/** Marks that the first section is open. Without it, its address shows the list of all sections. */
export const sectionQuery = "section";

/** What the navigation has to know about the current page, all paths are resolved and without a query */
export interface NavigationState {
    path: string;
    /** The pages the tabs lead to */
    tabs: string[];
    /** The pages the title leads to, from the outermost to the current one */
    title: string[];
    /** The page that lists the sections if one of them is open */
    sectionList?: string;
    /** The full path of the previous page in the history of the browser, if it belongs to the app */
    previous?: string;
}

/** `history`: like the back button of the browser, otherwise the page to go to */
export type BackStep = "history" | { to: string };

function split(fullPath: string): { path: string; hasSection: boolean } {
    const url = new URL(fullPath, "http://localhost");
    return { path: url.pathname, hasSection: url.searchParams.has(sectionQuery) };
}

function isBelow(path: string, parent: string): boolean {
    return path != parent && path.startsWith(parent.endsWith("/") ? parent : `${parent}/`);
}

/** Whether one of the tabs leads to this page. Otherwise it was opened from the page of a tab, such as an issue. */
export function isMainPage(state: Pick<NavigationState, "path" | "tabs" | "sectionList">): boolean {
    return state.sectionList == undefined && state.tabs.includes(state.path);
}

/**
 * Where the arrow in the header leads to: one level up, and from a page such as an issue to where it was opened.
 * If the level above is the previous page, the history is used, so that its filters and its position are kept.
 */
export function backStep(state: NavigationState): BackStep {
    const previous = state.previous == undefined ? undefined : split(state.previous);
    if (state.sectionList != undefined) {
        const cameFromList = previous?.path == state.sectionList && !previous.hasSection;
        return cameFromList ? "history" : { to: state.sectionList };
    }
    const parent = state.title.at(-2) ?? "/";
    if (isMainPage(state) && parent == state.path) {
        // it can be opened from everywhere and is in no list, so there is no level above
        const cameFromOutside = previous != undefined && previous.path != parent && !isBelow(previous.path, parent);
        return cameFromOutside ? "history" : { to: "/" };
    }
    if (isMainPage(state)) {
        const own = state.title.at(-1) ?? state.path;
        const cameFromParent =
            previous != undefined &&
            (previous.path == parent ||
                // e.g. an interface was opened in the details of its component
                (state.title.length > 2 &&
                    isBelow(previous.path, parent) &&
                    !`${previous.path}/`.startsWith(`${own}/`)));
        return cameFromParent ? "history" : { to: parent };
    }
    if (previous != undefined) {
        return "history";
    }
    const tab = state.tabs
        .filter((path) => isBelow(state.path, path))
        .sort((a, b) => b.length - a.length)
        .at(0);
    return { to: tab ?? parent };
}
