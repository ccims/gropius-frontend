/** Logic of the settings page for the rules, without anything of the page itself */
import type { JsonValue } from "./config";
import { equalsJson } from "./filters";

/** What to do if the stored rules are not the ones that were edited */
export type ConflictDecision = "overwrite" | "load" | "cancel";

export interface RulesStore {
    load(): Promise<unknown>;
    /** @returns what is stored then */
    save(config: unknown): Promise<unknown>;
    decide(): Promise<ConflictDecision>;
}

/**
 * Saves the rules, unless somebody else changed the stored ones in the meantime: then the user decides.
 *
 * @param edited the rules the new ones are based on
 * @returns the rules to go on with, undefined if nothing changes and the user wants to go on editing
 */
export async function saveRules(edited: unknown, newRules: unknown, store: RulesStore): Promise<unknown> {
    const stored = await store.load();
    if (!equalsJson(stored as JsonValue, edited as JsonValue)) {
        const decision = await store.decide();
        if (decision != "overwrite") {
            return decision == "load" ? stored : undefined;
        }
    }
    return await store.save(newRules);
}

/** The rules as text for the JSON editor */
export function textOfRules(config: unknown): string {
    return JSON.stringify(config, null, 2);
}

/**
 * The text of the JSON editor after other rules were saved
 *
 * @param text what is in the editor
 * @param oldText the text of the rules that were saved before
 * @param config the rules that are saved now
 * @returns the new rules, or the text if it has changes that are not saved
 */
export function textAfterSave(text: string, oldText: string, config: unknown): string {
    return text == oldText || isTextOf(text, config) ? textOfRules(config) : text;
}

/** Keys can have another order after saving */
function isTextOf(text: string, config: unknown): boolean {
    try {
        return equalsJson(JSON.parse(text), config as JsonValue);
    } catch {
        return false;
    }
}

/** Checks the name of a field in a form with one row per field: two of them would overwrite each other */
export function checkFieldName(name: string | null, rows: { name: string | null }[]): true | string {
    if (!name) {
        return "Field is a required field";
    }
    return rows.filter((row) => row.name == name).length == 1 || "There is another row for this field";
}
