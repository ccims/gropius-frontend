/** Logic of the settings page for the rules, without anything of the page itself */
import type { JsonValue } from "./config";
import { equalsJson } from "./filters";
import { parseValue } from "./describe";
import { MAX_CHARACTERISTICS, MAX_NAME_LENGTH, hasTooLargeNumber } from "./validate";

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
    if (equalsJson(stored as JsonValue, newRules as JsonValue)) {
        // e.g. if only the answer was lost the last time
        return stored;
    }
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

/** Checks the length of a text in a form, as the validator does */
export function checkLength(text: string | null | undefined, limit: number = MAX_NAME_LENGTH): true | string {
    return (text?.length ?? 0) <= limit || `At most ${limit} characters`;
}

/** Checks a value in a form, see {@link parseValue} */
export function checkValue(text: string | null | undefined): true | string {
    return !hasTooLargeNumber(parseValue(text ?? "")) || "A number is too large";
}

/** @param limit how many there may be */
export function checkCharacteristics(characteristics: string[], limit: number = MAX_CHARACTERISTICS): true | string {
    if (characteristics.length > limit) {
        return `At most ${limit} characteristics`;
    }
    return characteristics.map((entry) => checkLength(entry)).find((result) => result !== true) ?? true;
}

/** Checks the name of a field in a form with one row per field: two of them would overwrite each other */
export function checkFieldName(name: string | null, rows: { name: string | null }[]): true | string {
    if (!name) {
        return "Field is a required field";
    }
    return rows.filter((row) => row.name == name).length == 1 || "There is another row for this field";
}
