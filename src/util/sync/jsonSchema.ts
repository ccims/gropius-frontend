/**
 * A small JSON Schema (draft 2020-12) validator for the subset the sync schemas use (`sync-mapping.schema.json`,
 * `sync-report.schema.json`): `$ref` into `#/$defs`, `type` (one or a list), `const`, `enum`, `properties`,
 * `additionalProperties` (boolean or schema), `required`, `items`, `oneOf`, `maxItems`, `minimum`.
 * Annotations (`default`, `description`, `format`, ...) are ignored. Unsupported keywords are ignored too, so keep the
 * schemas within this subset (the tests check the copies in `schema/`).
 */

export interface JsonSchemaError {
    /** JSON pointer of the invalid value, "" for the root */
    path: string;
    message: string;
}

type Schema = Record<string, any> | boolean;

function typeOf(value: unknown): string {
    if (value === null) {
        return "null";
    }
    if (Array.isArray(value)) {
        return "array";
    }
    if (typeof value === "number") {
        return Number.isInteger(value) ? "integer" : "number";
    }
    return typeof value;
}

function matchesType(value: unknown, type: string): boolean {
    const actual = typeOf(value);
    return actual === type || (type === "number" && actual === "integer");
}

function pointerSegment(segment: string | number): string {
    return String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
}

function show(value: unknown): string {
    try {
        const text = JSON.stringify(value) ?? String(value);
        return text.length > 40 ? text.slice(0, 37) + "..." : text;
    } catch {
        return String(value);
    }
}

function deepEqual(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Validates [value] against [schema] ([root] resolves `$ref`s, default: [schema]); returns all errors, empty if valid
 */
export function validateJsonSchema(value: unknown, schema: Schema, root: Schema = schema): JsonSchemaError[] {
    const errors: JsonSchemaError[] = [];
    validate(value, schema, root, "", errors);
    return errors;
}

function resolveRef(ref: string, root: Schema): Schema {
    if (!ref.startsWith("#/") || typeof root !== "object") {
        throw new Error(`unsupported $ref ${ref}`);
    }
    let node: any = root;
    for (const segment of ref.slice(2).split("/")) {
        node = node?.[segment.replace(/~1/g, "/").replace(/~0/g, "~")];
    }
    if (node == undefined) {
        throw new Error(`unresolved $ref ${ref}`);
    }
    return node;
}

function validate(value: unknown, schema: Schema, root: Schema, path: string, errors: JsonSchemaError[]) {
    if (schema === true) {
        return;
    }
    if (schema === false) {
        errors.push({ path, message: "is not allowed" });
        return;
    }
    if (schema.$ref != undefined) {
        validate(value, resolveRef(schema.$ref, root), root, path, errors);
    }
    if (schema.type != undefined) {
        const types: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
        if (!types.some((type) => matchesType(value, type))) {
            errors.push({ path, message: `must be ${types.join(" or ")}, not ${show(value)}` });
            return;
        }
    }
    if ("const" in schema && !deepEqual(value, schema.const)) {
        errors.push({ path, message: `must be ${show(schema.const)}` });
        return;
    }
    if (Array.isArray(schema.enum) && !schema.enum.some((entry: unknown) => deepEqual(entry, value))) {
        errors.push({ path, message: `must be one of ${schema.enum.join(", ")}, not ${show(value)}` });
        return;
    }
    if (Array.isArray(schema.oneOf)) {
        const matching = schema.oneOf.filter(
            (option: Schema) => validateJsonSchema(value, option, root).length == 0
        ).length;
        if (matching != 1) {
            // report the errors of the closest option (the one with the fewest errors)
            const candidates = schema.oneOf.map((option: Schema) => {
                const optionErrors: JsonSchemaError[] = [];
                validate(value, option, root, path, optionErrors);
                return optionErrors;
            });
            candidates.sort((a: JsonSchemaError[], b: JsonSchemaError[]) => a.length - b.length);
            errors.push(
                ...(matching == 0 && candidates[0].length > 0
                    ? candidates[0]
                    : [{ path, message: "must match exactly one alternative" }])
            );
        }
    }
    if (typeof value === "number" && typeof schema.minimum === "number" && value < schema.minimum) {
        errors.push({ path, message: `must be at least ${schema.minimum}` });
    }
    if (Array.isArray(value)) {
        if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
            errors.push({ path, message: `must have at most ${schema.maxItems} entries` });
        }
        if (schema.items != undefined) {
            value.forEach((item, index) => validate(item, schema.items, root, `${path}/${index}`, errors));
        }
    }
    if (typeOf(value) === "object") {
        const object = value as Record<string, unknown>;
        const properties: Record<string, Schema> = schema.properties ?? {};
        for (const required of schema.required ?? []) {
            if (!(required in object)) {
                errors.push({ path, message: `misses the required key "${required}"` });
            }
        }
        for (const [key, entry] of Object.entries(object)) {
            const entryPath = `${path}/${pointerSegment(key)}`;
            if (key in properties) {
                validate(entry, properties[key], root, entryPath, errors);
            } else if (schema.additionalProperties === false) {
                errors.push({ path: entryPath, message: `unknown key "${key}"` });
            } else if (schema.additionalProperties != undefined && schema.additionalProperties !== true) {
                validate(entry, schema.additionalProperties, root, entryPath, errors);
            }
        }
    }
}
