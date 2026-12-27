/** Logic of the settings page for the rules, without anything of the page itself */
import type { JsonValue } from "./config";
import { equalsJson } from "./filters";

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
