/**
 * Checks the document with the rules of a project. Same rules, paths and messages as `PropagationConfigValidator` in
 * the backend, but finds all problems and not only the first one.
 */
import type { PropagationConfig } from "./config";

export const MAX_BYTES = 256 * 1024;
export const MAX_RULES = 200;
export const MAX_SCHEMAS = 100;
/** How many `and`, `or` and `not` may be nested in each other */
export const MAX_FILTER_DEPTH = 10;
/**
 * How many parts the filters of all rules may have together, as each of them is work for the browser of everybody who
 * uses the rules: each filter object, each condition on a field, and each entry of a list in them
 */
export const MAX_FILTER_PARTS = 2000;
/** Length of the names of rules, schemas and characteristics, and of a text with wildcards */
export const MAX_NAME_LENGTH = 200;
export const MAX_TITLE_LENGTH = 1000;
/** For each schema */
export const MAX_CHARACTERISTICS = 100;
/** For each schema */
export const MAX_FIELDS = 200;
/** How deep objects and arrays may be nested at all */
export const MAX_NESTING = 64;

export interface ConfigProblem {
    /** e.g. `interComponentRules[0].filterIssue`, empty for the document itself */
    path: string;
    message: string;
}

const RELATION_FILTER = ["template", "templatedFields"];
const NODE_FILTER = [...RELATION_FILTER, "name"];
const PARTNER_FILTER = [...NODE_FILTER, "kind", "component"];
const ISSUE_FILTER = ["template", "type", "state", "characteristics", "templatedFields"];
const DIRECTIONS = ["forward", "backward", "both"];
const OPERATORS = ["equals", "notEquals", "in", "less", "greater", "exists"];
const SIMPLE_KEY = /^[A-Za-z0-9_-]{1,50}$/;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
    return value != null && typeof value == "object" && !Array.isArray(value);
}

function quote(text: string): string {
    return JSON.stringify(text.length > 50 ? `${text.slice(0, 50)}...` : text);
}

function at(path: string, key: string | number): string {
    if (typeof key == "number") {
        return `${path}[${key}]`;
    }
    return SIMPLE_KEY.test(key) ? `${path}${path == "" ? "" : "."}${key}` : `${path}[${quote(key)}]`;
}

function isNestedTooDeep(value: unknown, depth = 0): boolean {
    if (value == null || typeof value != "object") {
        return false;
    }
    return depth >= MAX_NESTING || Object.values(value).some((child) => isNestedTooDeep(child, depth + 1));
}

/** JSON has no infinite numbers, but a number that is too large for JavaScript is read as one, and written as null */
export function hasTooLargeNumber(value: unknown): boolean {
    return pathsOfTooLargeNumbers(value, "").length > 0;
}

function pathsOfTooLargeNumbers(value: unknown, path: string): string[] {
    if (typeof value == "number") {
        return Number.isFinite(value) ? [] : [path];
    }
    if (value == null || typeof value != "object") {
        return [];
    }
    return Array.isArray(value)
        ? value.flatMap((entry, index) => pathsOfTooLargeNumbers(entry, at(path, index)))
        : Object.entries(value).flatMap(([key, entry]) => pathsOfTooLargeNumbers(entry, at(path, key)));
}

/** @returns all problems, empty if the document is valid */
export function validatePropagationConfig(document: unknown): ConfigProblem[] {
    const validator = new Validator();
    validator.validate(document);
    return validator.problems;
}

/** The document if it is valid */
export function parsePropagationConfig(document: unknown): PropagationConfig | undefined {
    return validatePropagationConfig(document).length == 0 ? (document as PropagationConfig) : undefined;
}

class Validator {
    readonly problems: ConfigProblem[] = [];
    private filterParts = 0;

    validate(root: unknown) {
        if (isNestedTooDeep(root)) {
            this.fail("", `nested more than ${MAX_NESTING} deep`);
            return;
        }
        pathsOfTooLargeNumbers(root, "").forEach((path) => this.fail(path, "the number is too large"));
        if (new TextEncoder().encode(JSON.stringify(root) ?? "").length > MAX_BYTES) {
            this.fail("", `larger than ${MAX_BYTES / 1024} KiB`);
            return;
        }
        if (!this.object(root, "")) {
            return;
        }
        if (root.version !== 1) {
            // a document of another version may have other keys
            this.fail("version", "version" in root ? "must be 1" : "is missing");
            return;
        }
        this.keys(root, "", ["version", "schemas", "interComponentRules", "intraComponentRules"]);
        const schemas = "schemas" in root && this.object(root.schemas, "schemas") ? root.schemas : undefined;
        const inter = this.array(root, "", "interComponentRules");
        const intra = this.array(root, "", "intraComponentRules");
        if (Object.keys(schemas ?? {}).length > MAX_SCHEMAS) {
            this.fail("schemas", `more than ${MAX_SCHEMAS} schemas`);
            return;
        }
        if (inter.length + intra.length > MAX_RULES) {
            this.fail("", `more than ${MAX_RULES} rules`);
            return;
        }
        Object.entries(schemas ?? {}).forEach(([key, schema]) => this.schema(schema, at("schemas", key)));
        inter.forEach((rule, index) => this.interComponentRule(rule, at("interComponentRules", index), schemas));
        intra.forEach((rule, index) => this.intraComponentRule(rule, at("intraComponentRules", index)));
    }

    private fail(path: string, message: string) {
        this.problems.push({ path, message });
    }

    private countFilterPart(path: string) {
        this.filterParts++;
        if (this.filterParts == MAX_FILTER_PARTS + 1) {
            this.fail(path, `more than ${MAX_FILTER_PARTS} filter parts in the document`);
        }
    }

    private object(value: unknown, path: string, message = "must be an object"): value is JsonObject {
        if (!isObject(value)) {
            this.fail(path, message);
            return false;
        }
        return true;
    }

    private keys(value: JsonObject, path: string, required: string[], optional: string[] = []) {
        for (const key of Object.keys(value)) {
            if (!required.includes(key) && !optional.includes(key)) {
                this.fail(at(path, key), "unknown key");
            }
        }
        for (const key of required) {
            if (!Object.hasOwn(value, key)) {
                this.fail(at(path, key), "is missing");
            }
        }
    }

    /** Calls `check` with the value of `key`; nothing to do if it is missing, `keys` reports that */
    private with(value: JsonObject, path: string, key: string, check: (value: unknown, path: string) => void) {
        if (Object.hasOwn(value, key)) {
            check(value[key], at(path, key));
        }
    }

    private string(value: JsonObject, path: string, key: string, message = "must be a string", others: unknown[] = []) {
        this.with(value, path, key, (entry, entryPath) => {
            if (typeof entry != "string" && !others.includes(entry)) {
                this.fail(entryPath, message);
            }
        });
    }

    private name(value: JsonObject, path: string, key: string) {
        this.string(value, path, key);
        this.with(value, path, key, (name, namePath) => this.length(name, namePath, MAX_NAME_LENGTH));
    }

    private length(text: unknown, path: string, limit: number) {
        if (typeof text == "string" && text.length > limit) {
            this.fail(path, `longer than ${limit} characters`);
        }
    }

    private oneOf(value: JsonObject, path: string, key: string, allowed: string[]) {
        this.with(value, path, key, (entry, entryPath) => {
            if (typeof entry != "string" || !allowed.includes(entry)) {
                this.fail(entryPath, `must be one of ${allowed.join(", ")}`);
            }
        });
    }

    private array(value: JsonObject, path: string, key: string): unknown[] {
        if (!Object.hasOwn(value, key)) {
            return [];
        }
        const entries = value[key];
        if (!Array.isArray(entries)) {
            this.fail(at(path, key), "must be an array");
            return [];
        }
        return entries;
    }

    private strings(value: JsonObject, path: string, key: string, check: (path: string) => void = () => {}) {
        this.array(value, path, key).forEach((entry, index) => {
            const entryPath = at(at(path, key), index);
            if (typeof entry != "string") {
                this.fail(entryPath, "must be a string");
            } else if (key == "characteristics") {
                this.length(entry, entryPath, MAX_NAME_LENGTH);
            }
            check(entryPath);
        });
    }

    private schema(schema: unknown, path: string) {
        if (!this.object(schema, path)) {
            return;
        }
        this.keys(
            schema,
            path,
            ["name", "template", "type", "state", "title", "templatedFields", "characteristics"],
            ["relationToSource"]
        );
        this.name(schema, path, "name");
        for (const key of ["template", "type", "state"]) {
            this.string(schema, path, key, "must be a string or true", [true]);
        }
        this.string(schema, path, "title", "must be a string, true or null", [true, null]);
        this.length(schema.title, at(path, "title"), MAX_TITLE_LENGTH);
        this.with(schema, path, "templatedFields", (fields, fieldsPath) => {
            if (fields !== true && this.object(fields, fieldsPath, "must be an object or true")) {
                if (Object.keys(fields).length > MAX_FIELDS) {
                    this.fail(fieldsPath, `more than ${MAX_FIELDS} templated fields`);
                    return;
                }
                for (const [name, field] of Object.entries(fields)) {
                    const fieldPath = at(fieldsPath, name);
                    if (
                        field !== true &&
                        this.object(field, fieldPath, "must be true or an object with the key value")
                    ) {
                        this.keys(field, fieldPath, ["value"]);
                    }
                }
            }
        });
        this.with(schema, path, "relationToSource", (relation, relationPath) => {
            if (this.object(relation, relationPath)) {
                this.keys(relation, relationPath, ["type", "direction"]);
                this.string(relation, relationPath, "type", "must be a string or null", [null]);
                this.oneOf(relation, relationPath, "direction", ["incoming", "outgoing"]);
            }
        });
        if (Array.isArray(schema.characteristics) && schema.characteristics.length > MAX_CHARACTERISTICS) {
            this.fail(at(path, "characteristics"), `more than ${MAX_CHARACTERISTICS} characteristics`);
        } else {
            this.strings(schema, path, "characteristics");
        }
    }

    private interComponentRule(rule: unknown, path: string, schemas: JsonObject | undefined) {
        if (!this.object(rule, path)) {
            return;
        }
        this.keys(rule, path, [
            "name",
            "filterIssue",
            "filterRelation",
            "filterRelationStart",
            "filterRelationEnd",
            "direction",
            "schema"
        ]);
        this.name(rule, path, "name");
        this.filterOf(rule, path, "filterIssue", ISSUE_FILTER);
        this.filterOf(rule, path, "filterRelation", RELATION_FILTER);
        this.filterOf(rule, path, "filterRelationStart", PARTNER_FILTER);
        this.filterOf(rule, path, "filterRelationEnd", PARTNER_FILTER);
        this.oneOf(rule, path, "direction", DIRECTIONS);
        this.string(rule, path, "schema");
        if (typeof rule.schema == "string" && schemas != undefined && !Object.hasOwn(schemas, rule.schema)) {
            this.fail(at(path, "schema"), `there is no schema ${quote(rule.schema)}`);
        }
    }

    private intraComponentRule(rule: unknown, path: string) {
        if (!this.object(rule, path)) {
            return;
        }
        const required = ["kind", "name", "filterIssue", "filterComponent", "direction"];
        let directions = DIRECTIONS;
        if (rule.kind == "component-interface") {
            this.keys(rule, path, [...required, "filterInterface"]);
            this.filterOf(rule, path, "filterInterface", NODE_FILTER);
            directions = ["component-interface", "interface-component", "both"];
        } else if (rule.kind == "interface-interface") {
            this.keys(rule, path, [...required, "filterIncoming", "filterOutgoing"], ["filterDependencyName"]);
            this.name(rule, path, "filterDependencyName");
            this.filterOf(rule, path, "filterIncoming", NODE_FILTER);
            this.filterOf(rule, path, "filterOutgoing", NODE_FILTER);
        } else {
            this.fail(
                at(path, "kind"),
                "kind" in rule ? "must be one of component-interface, interface-interface" : "is missing"
            );
            return;
        }
        this.name(rule, path, "name");
        this.filterOf(rule, path, "filterIssue", ISSUE_FILTER);
        this.filterOf(rule, path, "filterComponent", NODE_FILTER);
        this.oneOf(rule, path, "direction", directions);
    }

    private filterOf(rule: JsonObject, path: string, key: string, keys: string[]) {
        this.with(rule, path, key, (filter, filterPath) => this.filter(filter, filterPath, keys, 0));
    }

    /** @param depth how many combinations contain the filter */
    private filter(filter: unknown, path: string, keys: string[], depth: number) {
        if (!this.object(filter, path)) {
            return;
        }
        this.countFilterPart(path);
        const combination = ["and", "or", "not"].find((key) => Object.hasOwn(filter, key));
        if (combination == undefined) {
            this.condition(filter, path, keys, depth);
        } else if (depth == MAX_FILTER_DEPTH) {
            this.fail(path, `filters are nested more than ${MAX_FILTER_DEPTH} deep`);
        } else if (Object.keys(filter).length > 1) {
            this.fail(path, `"${combination}" must be the only key`);
        } else if (combination == "not") {
            this.filter(filter.not, at(path, "not"), keys, depth + 1);
        } else {
            this.array(filter, path, combination).forEach((operand, index) =>
                this.filter(operand, at(at(path, combination), index), keys, depth + 1)
            );
        }
    }

    private fieldCondition(condition: JsonObject, path: string) {
        this.countFilterPart(path);
        this.keys(condition, path, ["op"], ["value"]);
        this.oneOf(condition, path, "op", OPERATORS);
        const { op, value } = condition;
        const valuePath = at(path, "value");
        if (typeof op != "string" || !OPERATORS.includes(op)) {
            return;
        }
        if (op == "exists") {
            if (Object.hasOwn(condition, "value")) {
                this.fail(valuePath, "is not allowed for exists");
            }
        } else if (!Object.hasOwn(condition, "value")) {
            this.fail(valuePath, "is missing");
        } else if (op == "in") {
            this.array(condition, path, "value").forEach((_, index) => this.countFilterPart(at(valuePath, index)));
        } else if (["less", "greater"].includes(op) && typeof value != "number" && typeof value != "string") {
            this.fail(valuePath, "must be a number or a string");
        }
    }

    private condition(filter: JsonObject, path: string, keys: string[], depth: number) {
        this.keys(filter, path, [], keys);
        for (const key of ["template", "type", "state", "characteristics"].filter((entry) => keys.includes(entry))) {
            this.strings(filter, path, key, (entryPath) => this.countFilterPart(entryPath));
        }
        if (keys.includes("name")) {
            this.name(filter, path, "name");
        }
        if (keys.includes("kind")) {
            this.oneOf(filter, path, "kind", ["component", "interface"]);
        }
        if (keys.includes("component")) {
            this.with(filter, path, "component", (component, componentPath) =>
                this.filter(component, componentPath, NODE_FILTER, depth)
            );
        }
        this.with(filter, path, "templatedFields", (fields, fieldsPath) => {
            if (this.object(fields, fieldsPath)) {
                for (const [name, condition] of Object.entries(fields)) {
                    const conditionPath = at(fieldsPath, name);
                    if (this.object(condition, conditionPath)) {
                        this.fieldCondition(condition, conditionPath);
                    }
                }
            }
        });
    }
}
