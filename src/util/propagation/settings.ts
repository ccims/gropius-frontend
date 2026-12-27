/** Logic of the settings page for the rules, without anything of the page itself */

/** Checks the name of a field in a form with one row per field: two of them would overwrite each other */
export function checkFieldName(name: string | null, rows: { name: string | null }[]): true | string {
    if (!name) {
        return "Field is a required field";
    }
    return rows.filter((row) => row.name == name).length == 1 || "There is another row for this field";
}
