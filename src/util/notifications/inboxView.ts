import type { NotificationState } from "@/gql/graphql";

/** The parts of the inbox. They differ in the query of the address only, so all of them are the same page. */
export type InboxView = "inbox" | "unread" | "done";

export const viewStates: Record<InboxView, NotificationState[]> = {
    inbox: ["UNREAD", "READ"],
    unread: ["UNREAD"],
    done: ["DONE"]
};

export function parseView(query: unknown): InboxView {
    switch (query) {
        case "unread":
        case "done":
            return query;
        default:
            return "inbox";
    }
}

/** Several values in one parameter, in the order of the possible ones. Unknown ones are left out, e.g. of an old link. */
export function parseChoices<T extends string>(query: unknown, possible: T[]): T[] {
    const values = typeof query == "string" ? query.split(",") : [];
    return possible.filter((value) => values.includes(value));
}

/** The entries are ordered by their last event, so the first one tells whether there is something new */
export function isNewer(updatedAt: string | undefined, seen: string | undefined): boolean {
    return updatedAt != undefined && (seen == undefined || Date.parse(updatedAt) > Date.parse(seen));
}

/** Everything up to here was seen. The clock of this device may be behind the one of the backend. */
export function seenUntil(loadedAt: Date, updateTimes: string[]): Date {
    return new Date(Math.max(loadedAt.getTime(), ...updateTimes.map((time) => new Date(time).getTime())));
}
