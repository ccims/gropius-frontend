/**
 * The mapping profile of an IMSProject (cohort sync), stored as JSON in its templated field `sync-mapping`: how Gropius
 * values (components, template, type, state, priority, enum fields, assignments, relations) are represented in the
 * IMS (labels, native fields, native links, the description section). Mirrors gropius-sync
 * `sync-core/.../mapping/MappingProfile.kt`; its JSON Schema is copied to `schema/sync-mapping.schema.json` (keep in
 * sync with gropius-sync `sync-core/src/main/resources/gropius/sync/core/mapping/sync-mapping.schema.json`).
 *
 * Three levels of checks:
 * - [syncMappingErrors]: structural, like `MappingProfile.parse` (strict, fails closed: unknown keys, wrong types,
 *   unknown enum spelling and a missing `version` make the sync block the project with MAPPING_INVALID),
 * - [validateMapping]: semantic checks against the Gropius vocabulary and the adapter capabilities, a port of the
 *   engine's `DefaultMappingValidator` (same codes and paths); the engine's verdict is in the sync report
 *   (`report.mapping.errors`) and wins,
 * - the label preview ([mappingLabels]) shows which native labels the profile produces, with the engine's key
 *   derivation ([slugKey], [fillKeyTable]) and label naming (`LabelVocabulary`).
 *
 * Keys, labels and findings are checked against the engine's shared vectors (`__tests__/fixtures/mapping-vectors.json`,
 * a byte-identical copy of gropius-sync sync-core `cohort-sync/mapping-vectors.json`).
 *
 * The editor works on the stored JSON object ([withMappingValue] / [withoutMappingValue]) and reads it through
 * [effectiveMapping] (defaults filled in), so keys the user did not touch stay absent and unknown keys are not
 * silently dropped (they are reported as errors instead, like the sync does).
 */
import mappingJsonSchema from "./schema/sync-mapping.schema.json";
import { validateJsonSchema } from "./jsonSchema";
import { sha256Hex } from "./sha256";

/** Name of the templated field of an IMSProject that holds the mapping */
export const SYNC_MAPPING_FIELD = "sync-mapping";

/** Metadata `gropius-type` of the field's JTD (`MappingProfile.JTD_SCHEMA`) */
export const SYNC_MAPPING_GROPIUS_TYPE = "sync-mapping";

export const MAPPING_VERSION = 1;

export const routingCarriers = ["label", "native-component", "none"] as const;
export type RoutingCarrier = (typeof routingCarriers)[number];
export const stateCarriers = ["label", "native-status", "none"] as const;
export type StateCarrier = (typeof stateCarriers)[number];
export const typeCarriers = ["label", "native-type", "none"] as const;
export type TypeCarrier = (typeof typeCarriers)[number];
export const priorityCarriers = ["label", "native-priority", "none"] as const;
export type PriorityCarrier = (typeof priorityCarriers)[number];
export const labelStyles = ["PLAIN", "SCOPED"] as const;
export type LabelStyle = (typeof labelStyles)[number];
export const nativeAssigneeModes = ["PRIMARY", "ALL", "OFF"] as const;
export type NativeAssigneeMode = (typeof nativeAssigneeModes)[number];
export const relationsModes = ["OFF", "ALL_AS_LINK", "BY_TYPE"] as const;
export type RelationsMode = (typeof relationsModes)[number];
/** Native link kinds; OTHER is only read (a platform-specific link type), never written */
export const nativeLinkKinds = ["RELATES", "BLOCKS", "PARENT_CHILD", "OTHER"] as const;
export type NativeLinkKind = (typeof nativeLinkKinds)[number];
export const sectionModes = ["ON", "OFF"] as const;
export type SectionMode = (typeof sectionModes)[number];

export interface ComponentRouting {
    carrier: RoutingCarrier;
    prefix: string | null;
    /** scope trackable id -> label suffix */
    aliases: Record<string, string>;
}

export interface RoutingMapping {
    keepOnPrimary: boolean;
    components: ComponentRouting;
}

export interface NativeFieldMapping {
    field: string;
    /** Gropius value -> native value (integers for int fields such as GitLab weight) */
    values: Record<string, string | number | boolean>;
}

export interface EnumFieldMapping {
    labelPrefix: string | null;
    /** enum value -> full label name */
    labels: Record<string, string>;
    native: NativeFieldMapping | null;
}

/** A free-text templated field on a native field of type `string` */
export interface TextFieldMapping {
    /** Name of the native field */
    native: string;
}

export interface NativeAssigneeMapping {
    /** AssignmentType id; null = assignments of any type */
    role: string | null;
    mode: NativeAssigneeMode;
}

export interface TemplatePolicy {
    defaultType: string | null;
    initialState: string | null;
    closedState: string | null;
    reopenState: string | null;
    autoStates: boolean;
    /** IssueState id -> bucket */
    stateBuckets: Record<string, string>;
    /** bucket (native-status: native status) -> IssueState id */
    bucketDefaults: Record<string, string>;
    requiredFields: Record<string, unknown>;
    enumFields: Record<string, EnumFieldMapping>;
    /** templated field name -> native text field */
    textFields: Record<string, TextFieldMapping>;
    nativeAssignee: NativeAssigneeMapping;
}

export interface TemplatesMapping {
    default: string | null;
    /** IssueTemplate id -> policy */
    policies: Record<string, TemplatePolicy>;
}

interface CarrierMapping<C extends string> {
    carrier: C;
    prefix: string | null;
    field: string | null;
    values: Record<string, string>;
}

/** How a native status may be reached ([StateMapping.transitions]); without a rule only a direct transition is used */
export interface TransitionRule {
    /** Statuses the sync may pass through, in order */
    via: string[];
    /** Transition field -> value, e.g. `resolution` -> `Done` */
    fields: Record<string, unknown>;
}

/** native-status: several states may share a native value; `bucketDefaults[<value>]` of the policy then picks one */
export interface StateMapping extends CarrierMapping<StateCarrier> {
    labelStyle: LabelStyle;
    /** target native status -> rule */
    transitions: Record<string, TransitionRule>;
}

export interface TypeMapping extends CarrierMapping<TypeCarrier> {
    aliases: Record<string, string>;
}

export interface PriorityMapping extends CarrierMapping<PriorityCarrier> {
    aliases: Record<string, string>;
}

export interface VocabularyMapping {
    state: StateMapping;
    type: TypeMapping;
    priority: PriorityMapping;
}

export interface RelationRule {
    type: string;
    native: NativeLinkKind;
    reverse: boolean;
}

export interface RelationsMapping {
    mode: RelationsMode;
    link: NativeLinkKind;
    byType: RelationRule[];
    importUntyped: boolean;
}

export interface SectionMapping {
    mode: SectionMode;
}

export interface LabelsMapping {
    ordinary: boolean;
    ignorePrefixes: string[];
}

/** A mapping profile with every default filled in ([effectiveMapping]) */
export interface MappingProfile {
    version: number;
    routing: RoutingMapping;
    templates: TemplatesMapping;
    vocabulary: VocabularyMapping;
    relations: RelationsMapping;
    section: SectionMapping;
    labels: LabelsMapping;
}

/** The stored value: null (no mapping = plain sync), an object, or a string holding one (as the sync reads it) */
export type StoredSyncMapping = Record<string, unknown> | string | null | undefined;

/** One finding; [path] is a JSON pointer into the profile, as in the sync report's `mapping.errors` */
export interface MappingIssue {
    path: string;
    code: string;
    message: string;
}

// ------------------------------------------------------------------ structure

function isObject(value: unknown): value is Record<string, any> {
    return value != null && typeof value === "object" && !Array.isArray(value);
}

/**
 * The stored value as an object, like `MappingProfile.parse` reads it: null / undefined -> null (no mapping), an
 * object, or a string holding a JSON object; anything else -> undefined (invalid).
 */
export function storedMappingObject(stored: unknown): Record<string, any> | null | undefined {
    if (stored == undefined) {
        return null;
    }
    let value = stored;
    if (typeof value === "string") {
        try {
            value = JSON.parse(value);
        } catch {
            return undefined;
        }
    }
    return isObject(value) ? value : undefined;
}

/**
 * The source text of the value of the top-level member [name] of a JSON object text (the last one, as JSON.parse
 * keeps), or undefined if there is none. [text] must be valid JSON.
 */
function topLevelMemberText(text: string, name: string): string | undefined {
    let i = 0;
    const skipSpace = () => {
        while (i < text.length && " \t\n\r".includes(text[i])) {
            i++;
        }
    };
    const skipString = () => {
        for (i++; text[i] != '"'; i++) {
            if (text[i] == "\\") {
                i++;
            }
        }
        i++;
    };
    const skipValue = () => {
        if (text[i] == '"') {
            skipString();
            return;
        }
        let depth = 0;
        while (i < text.length) {
            const char = text[i];
            if (char == '"') {
                skipString();
                continue;
            }
            if (char == "{" || char == "[") {
                depth++;
            } else if (char == "}" || char == "]") {
                if (depth == 0) {
                    return;
                }
                depth--;
            } else if (depth == 0 && (char == "," || " \t\n\r".includes(char))) {
                return;
            }
            i++;
        }
    };
    skipSpace();
    if (text[i] != "{") {
        return undefined;
    }
    i++;
    let result: string | undefined;
    for (;;) {
        skipSpace();
        if (text[i] != '"') {
            return result;
        }
        const keyStart = i;
        skipString();
        const key = JSON.parse(text.slice(keyStart, i));
        skipSpace();
        i++; // :
        skipSpace();
        const valueStart = i;
        skipValue();
        if (key === name) {
            result = text.slice(valueStart, i);
        }
        skipSpace();
        if (text[i] != ",") {
            return result;
        }
        i++;
    }
}

/**
 * The integer sync-core reads from a JSON number literal (kotlinx `JsonPrimitive.intOrNull`): digits with an optional
 * exponent and an integral value in the Int range; a fraction part (`1.0`) is never an integer. Null if none.
 */
function engineInt(literal: string): number | null {
    const match = /^(-?)(\d+)(?:[eE]([+-]?\d+))?$/.exec(literal);
    if (match == null) {
        return null;
    }
    let mantissa = BigInt(match[2]);
    const exponent = Number(match[3] ?? "0");
    if (mantissa > 2n ** 63n - 1n || Math.abs(exponent) > 40) {
        return mantissa == 0n ? 0 : null;
    }
    const scale = 10n ** BigInt(Math.abs(exponent));
    if (exponent < 0) {
        if (mantissa % scale != 0n) {
            return null;
        }
        mantissa /= scale;
    } else {
        mantissa *= scale;
    }
    const value = match[1] == "-" ? -mantissa : mantissa;
    return value >= -(2n ** 31n) && value < 2n ** 31n ? Number(value) : null;
}

const VERSION_ERROR: MappingIssue = {
    path: "/version",
    code: "VERSION",
    message: `version must be ${MAPPING_VERSION}`
};

/**
 * Errors only the JSON text shows: the sync reads `version` as an integer literal, so `"version": 1.0` (which
 * JSON.parse turns into 1) blocks the project. Empty if [text] is no JSON object (other checks report that).
 */
export function syncMappingTextErrors(text: string): MappingIssue[] {
    try {
        JSON.parse(text);
    } catch {
        return [];
    }
    const version = topLevelMemberText(text, "version");
    if (version != undefined && Number(version) === MAPPING_VERSION && engineInt(version) !== MAPPING_VERSION) {
        return [{ ...VERSION_ERROR, message: `version must be ${MAPPING_VERSION} (an integer, not ${version})` }];
    }
    return [];
}

/**
 * Structural errors of the stored value, empty if it is valid or null (no mapping). Same verdict as
 * `MappingProfile.parse` in sync-core: with any of these the sync does not sync the IMSProject (MAPPING_INVALID).
 * A stored string is checked as text as well ([syncMappingTextErrors]); an object can no longer tell `1.0` from `1`.
 */
export function syncMappingErrors(stored: unknown): MappingIssue[] {
    const value = storedMappingObject(stored);
    if (value === undefined) {
        return [{ path: "", code: "STRUCTURE", message: "must be a JSON object" }];
    }
    if (value === null) {
        return [];
    }
    if (value.version !== MAPPING_VERSION) {
        return [VERSION_ERROR];
    }
    if (typeof stored === "string") {
        const textErrors = syncMappingTextErrors(stored);
        if (textErrors.length > 0) {
            return textErrors;
        }
    }
    return validateJsonSchema(value, mappingJsonSchema as any).map((error) => ({
        path: error.path,
        code: "STRUCTURE",
        message: error.message
    }));
}

/** Display text of a finding, e.g. `/vocabulary/state/carrier: must be one of ...` */
export function mappingIssueText(issue: MappingIssue): string {
    return issue.path ? `${issue.path}: ${issue.message}` : issue.message;
}

/** Keys whose children are named by the user or by node ids */
const namedChildren = new Set([
    "values",
    "aliases",
    "bucketDefaults",
    "transitions",
    "fields",
    "enumFields",
    "textFields"
]);

const placeNames: Record<string, string> = {
    routing: "Routing",
    components: "components",
    state: "State",
    type: "Type",
    priority: "Priority",
    values: "",
    aliases: "alias of",
    carrier: "carrier",
    field: "native field",
    labelStyle: "label style",
    transitions: "way to",
    via: "step",
    default: "default template",
    bucketDefaults: "default state for",
    enumFields: "field",
    textFields: "text field",
    defaultType: "default type",
    initialState: "initial state",
    reopenState: "reopen state",
    closedState: "closed state",
    nativeAssignee: "native assignee",
    relations: "Relations",
    byType: "rule",
    section: "Section",
    labels: "Labels"
};

/** Node id -> name; a name that several entries have (e.g. "Open" of two templates) gets the template's name */
function catalogNames(catalog: MappingCatalog): Map<string, string> {
    const names = new Map(
        [...catalog.trackables, ...(catalog.scopeCandidates ?? [])].map((trackable) => [trackable.id, trackable.name])
    );
    for (const list of ["states", "types", "priorities", "assignmentTypes", "relationTypes"] as const) {
        const uses = new Map<string, Set<string>>();
        for (const template of catalog.templates) {
            template[list].forEach((entry) => uses.set(entry.name, (uses.get(entry.name) ?? new Set()).add(entry.id)));
        }
        for (const template of catalog.templates) {
            for (const entry of template[list]) {
                names.set(entry.id, uses.get(entry.name)!.size > 1 ? `${entry.name} (${template.name})` : entry.name);
            }
        }
    }
    catalog.templates.forEach((template) => names.set(template.id, template.name));
    return names;
}

/**
 * Where a finding is, in the words of the editor: `/vocabulary/state/values/<id>` -> `State › "In review"`. Unknown ids
 * and keys are shown as they are; empty for a finding about the whole mapping.
 */
export function mappingIssuePlace(path: string, catalog?: MappingCatalog | null): string {
    let segments = path
        .split("/")
        .slice(1)
        .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"));
    const names = catalog == undefined ? new Map<string, string>() : catalogNames(catalog);
    const quoted = (segment: string) => `"${names.get(segment) ?? segment}"`;
    const place: string[] = [];
    if (segments[0] == "templates" && (segments.length == 1 || segments[1] == "policies")) {
        place.push(segments.length > 2 ? `Template ${quoted(segments[2])}` : "Templates");
        segments = segments.slice(3);
    } else if (segments.length > 1 && (segments[0] == "vocabulary" || segments[0] == "templates")) {
        segments = segments.slice(1);
    }
    for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        const name = Object.hasOwn(placeNames, segment) ? placeNames[segment] : segment;
        const child = segments[i + 1];
        if (child != undefined && (namedChildren.has(segment) || /^\d+$/.test(child))) {
            const entry = namedChildren.has(segment) ? quoted(child) : String(Number(child) + 1);
            place.push(`${name} ${entry}`.trim());
            i++;
        } else if (name != "") {
            place.push(name);
        }
    }
    return place.join(" › ");
}

/** Display text of a finding of [validateMapping] or the sync, with names instead of the ids in its path */
export function mappingFindingText(
    issue: Pick<MappingIssue, "path" | "message">,
    catalog?: MappingCatalog | null
): string {
    const place = mappingIssuePlace(issue.path, catalog);
    return place ? `${place}: ${issue.message}` : issue.message;
}

function str(value: unknown): string | null {
    return typeof value === "string" ? value : null;
}

function stringMap(value: unknown): Record<string, string> {
    const result: Record<string, string> = {};
    if (isObject(value)) {
        for (const [key, entry] of Object.entries(value)) {
            if (typeof entry === "string") {
                result[key] = entry;
            }
        }
    }
    return result;
}

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
    return values.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

function effectivePolicy(value: unknown): TemplatePolicy {
    const policy = isObject(value) ? value : {};
    const enumFields: Record<string, EnumFieldMapping> = {};
    if (isObject(policy.enumFields)) {
        for (const [name, entry] of Object.entries(policy.enumFields)) {
            const field = isObject(entry) ? entry : {};
            const native = isObject(field.native) ? field.native : undefined;
            const nativeValues: Record<string, string | number | boolean> = {};
            if (native != undefined && isObject(native.values)) {
                for (const [key, nativeValue] of Object.entries(native.values)) {
                    if (["string", "number", "boolean"].includes(typeof nativeValue)) {
                        nativeValues[key] = nativeValue as string | number | boolean;
                    }
                }
            }
            enumFields[name] = {
                labelPrefix: str(field.labelPrefix),
                labels: stringMap(field.labels),
                native: native == undefined ? null : { field: str(native.field) ?? "", values: nativeValues }
            };
        }
    }
    const textFields: Record<string, TextFieldMapping> = {};
    if (isObject(policy.textFields)) {
        for (const [name, entry] of Object.entries(policy.textFields)) {
            textFields[name] = { native: (isObject(entry) ? str(entry.native) : null) ?? "" };
        }
    }
    const assignee = isObject(policy.nativeAssignee) ? policy.nativeAssignee : {};
    return {
        defaultType: str(policy.defaultType),
        initialState: str(policy.initialState),
        closedState: str(policy.closedState),
        reopenState: str(policy.reopenState),
        autoStates: bool(policy.autoStates, true),
        stateBuckets: stringMap(policy.stateBuckets),
        bucketDefaults: stringMap(policy.bucketDefaults),
        requiredFields: isObject(policy.requiredFields) ? { ...policy.requiredFields } : {},
        enumFields,
        textFields,
        nativeAssignee: { role: str(assignee.role), mode: oneOf(nativeAssigneeModes, assignee.mode, "ALL") }
    };
}

function transitionRules(value: unknown): Record<string, TransitionRule> {
    const rules: Record<string, TransitionRule> = {};
    if (isObject(value)) {
        for (const [target, entry] of Object.entries(value)) {
            const rule = isObject(entry) ? entry : {};
            rules[target] = {
                via: Array.isArray(rule.via) ? rule.via.filter((step: unknown) => typeof step === "string") : [],
                fields: isObject(rule.fields) ? { ...rule.fields } : {}
            };
        }
    }
    return rules;
}

/**
 * The profile with all defaults filled in (D17: absent = plain sync), for display and the checks. Reads leniently:
 * invalid parts show their defaults, [syncMappingErrors] tells whether the stored value is valid at all. Null if there
 * is no mapping (or the stored value is not an object).
 */
export function effectiveMapping(stored: StoredSyncMapping): MappingProfile | null {
    const value = storedMappingObject(stored);
    if (value == undefined) {
        return null;
    }
    const routing = isObject(value.routing) ? value.routing : {};
    const components = isObject(routing.components) ? routing.components : {};
    const templates = isObject(value.templates) ? value.templates : {};
    const policies: Record<string, TemplatePolicy> = {};
    if (isObject(templates.policies)) {
        for (const [id, policy] of Object.entries(templates.policies)) {
            policies[id] = effectivePolicy(policy);
        }
    }
    const vocabulary = isObject(value.vocabulary) ? value.vocabulary : {};
    const state = isObject(vocabulary.state) ? vocabulary.state : {};
    const type = isObject(vocabulary.type) ? vocabulary.type : {};
    const priority = isObject(vocabulary.priority) ? vocabulary.priority : {};
    const relations = isObject(value.relations) ? value.relations : {};
    const section = isObject(value.section) ? value.section : {};
    const labels = isObject(value.labels) ? value.labels : {};
    return {
        version: typeof value.version === "number" ? value.version : MAPPING_VERSION,
        routing: {
            keepOnPrimary: bool(routing.keepOnPrimary, true),
            components: {
                carrier: oneOf(routingCarriers, components.carrier, "none"),
                prefix: str(components.prefix),
                aliases: stringMap(components.aliases)
            }
        },
        templates: { default: str(templates.default), policies },
        vocabulary: {
            state: {
                carrier: oneOf(stateCarriers, state.carrier, "none"),
                prefix: str(state.prefix),
                labelStyle: oneOf(labelStyles, state.labelStyle, "PLAIN"),
                field: str(state.field),
                values: stringMap(state.values),
                transitions: transitionRules(state.transitions)
            },
            type: {
                carrier: oneOf(typeCarriers, type.carrier, "none"),
                prefix: str(type.prefix),
                aliases: stringMap(type.aliases),
                field: str(type.field),
                values: stringMap(type.values)
            },
            priority: {
                carrier: oneOf(priorityCarriers, priority.carrier, "none"),
                prefix: str(priority.prefix),
                aliases: stringMap(priority.aliases),
                field: str(priority.field),
                values: stringMap(priority.values)
            }
        },
        relations: {
            mode: oneOf(relationsModes, relations.mode, "OFF"),
            link: oneOf(nativeLinkKinds, relations.link, "RELATES"),
            byType: Array.isArray(relations.byType)
                ? relations.byType.filter(isObject).map((rule: Record<string, any>) => ({
                      type: str(rule.type) ?? "",
                      native: oneOf(nativeLinkKinds, rule.native, "RELATES"),
                      reverse: bool(rule.reverse, false)
                  }))
                : [],
            importUntyped: bool(relations.importUntyped, false)
        },
        section: {
            mode: oneOf(sectionModes, section.mode, "OFF")
        },
        labels: {
            ordinary: bool(labels.ordinary, true),
            ignorePrefixes: Array.isArray(labels.ignorePrefixes)
                ? labels.ignorePrefixes.filter((prefix: unknown) => typeof prefix === "string")
                : []
        }
    };
}

/**
 * Deep copy of a JSON value. Unlike structuredClone this also copies Vue reactive proxies (which structuredClone
 * rejects); undefined stays undefined.
 */
export function cloneJson<T>(value: T): T {
    return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

/**
 * Returns a new stored mapping with the value at [path] set (missing objects on the way are created). A value that
 * is not an object (invalid) is replaced by `{"version": 1}` first.
 */
export function withMappingValue(
    stored: StoredSyncMapping,
    path: readonly string[],
    value: unknown
): Record<string, any> {
    const root: Record<string, any> = cloneJson(storedMappingObject(stored) ?? { version: MAPPING_VERSION });
    if (path.length == 0) {
        return isObject(value) ? cloneJson(value) : root;
    }
    let node = root;
    for (const segment of path.slice(0, -1)) {
        // objects and arrays (segment = index) on the way are kept, anything else is replaced by an object
        if (node[segment] == null || typeof node[segment] !== "object") {
            node[segment] = {};
        }
        node = node[segment];
    }
    node[path[path.length - 1]] = cloneJson(value);
    return root;
}

/**
 * Returns a new stored mapping without the value at [path], so it takes its default again; objects that become empty
 * on the way are removed too (not the root). Null stays null.
 */
export function withoutMappingValue(stored: StoredSyncMapping, path: readonly string[]): StoredSyncMapping {
    const value = storedMappingObject(stored);
    if (value == undefined || path.length == 0) {
        return value === undefined ? null : value;
    }
    const root: Record<string, any> = cloneJson(value);
    const nodes: Record<string, any>[] = [root];
    for (const segment of path.slice(0, -1)) {
        const next = nodes[nodes.length - 1][segment];
        if (!isObject(next)) {
            return root;
        }
        nodes.push(next);
    }
    delete nodes[nodes.length - 1][path[path.length - 1]];
    for (let i = nodes.length - 1; i > 0; i--) {
        if (Object.keys(nodes[i]).length == 0) {
            delete nodes[i - 1][path[i - 1]];
        } else {
            break;
        }
    }
    return root;
}

/**
 * True if the JTD schema of a templated field marks it as the sync mapping (`MappingProfile.JTD_SCHEMA`:
 * `{"nullable":true,"metadata":{"gropius-type":"sync-mapping"}}`), so the dedicated editor replaces the generic form.
 */
export function isSyncMappingSchema(name: string, schema: any): boolean {
    return (
        name === SYNC_MAPPING_FIELD &&
        isObject(schema) &&
        isObject(schema.metadata) &&
        schema.metadata["gropius-type"] === SYNC_MAPPING_GROPIUS_TYPE
    );
}

// ------------------------------------------------------------------ catalog and capabilities

export interface CatalogEntry {
    id: string;
    name: string;
}

export interface CatalogState extends CatalogEntry {
    open: boolean;
}

export interface CatalogRelationType extends CatalogEntry {
    inverseName?: string | null;
}

/**
 * An IssueTemplate with its effective vocabulary (api-sync `SyncCatalogTemplate`, or built from api-public
 * IssueTemplates). [fieldSpecs]: templated field name -> JTD schema.
 */
export interface CatalogTemplate extends CatalogEntry {
    deprecated?: boolean;
    abstract?: boolean;
    /** An issue on the primary or a scope trackable uses this template (unknown: undefined) */
    inUse?: boolean;
    fieldSpecs: Record<string, any>;
    states: CatalogState[];
    types: CatalogEntry[];
    priorities: CatalogEntry[];
    assignmentTypes: CatalogEntry[];
    relationTypes: CatalogRelationType[];
}

export interface CatalogTrackable extends CatalogEntry {
    kind?: "PROJECT" | "COMPONENT" | string;
    primary?: boolean;
}

/** What the editor knows about the Gropius side; each part may be unknown (empty) */
export interface MappingCatalog {
    templates: CatalogTemplate[];
    /** Primary trackable and scope trackables */
    trackables: CatalogTrackable[];
    /** Components of a Project primary that are not in scope; they get keys too (sync-core `KeyTable.fill`) */
    scopeCandidates?: CatalogEntry[];
}

/** A native field the adapter supports (sync-core `NativeFieldDescriptor`) */
export interface NativeFieldInfo {
    name: string;
    type?: string;
    values?: unknown[] | null;
    writable?: boolean;
    /** For a status field: the values that count as closed; null / undefined = unknown */
    closedValues?: string[] | null;
}

/** Adapter capabilities as published in the report (`report.capabilities`); all optional */
export interface MappingCapabilities {
    maxAssignees?: number | null;
    labelNameMaxLength?: number | null;
    labelForbiddenChars?: string | string[] | null;
    exclusiveLabelScopes?: string | null;
    linkKinds?: string[] | null;
    crossProjectLinks?: boolean | null;
    nativeFields?: NativeFieldInfo[] | null;
    structuredCarrier?: string | null;
}

export interface MappingContext {
    /** undefined = unknown (no MANAGE_IMS): catalog checks are skipped */
    catalog?: MappingCatalog;
    /** null / undefined = unknown (no report yet): capability checks are skipped */
    capabilities?: MappingCapabilities | null;
    /**
     * Known keys (`"<kind>:<nodeId>"` -> key), e.g. from the report's resolved vocabulary; keys of other catalog nodes
     * are derived like the sync does on first sight ([fillKeyTable])
     */
    keys?: Record<string, string>;
}

/** Default of `labelNameMaxLength` when the adapter does not report one (sync-core DEFAULT_LABEL_NAME_MAX_LENGTH) */
export const DEFAULT_LABEL_NAME_MAX_LENGTH = 50;

/**
 * The enum values of a templated field whose JTD is a root string enum (`{"enum": [...]}`, possibly nullable, with
 * metadata), else null: only such fields can be projected (design §2.6, sync-core `EnumFields.schema`: other keywords,
 * no values or duplicate values make it no enum field).
 */
export function enumFieldValues(schema: unknown): string[] | null {
    if (!isObject(schema) || !Array.isArray(schema.enum)) {
        return null;
    }
    if (Object.keys(schema).some((key) => !["enum", "nullable", "metadata"].includes(key))) {
        return null;
    }
    const values: unknown[] = schema.enum;
    if (values.length == 0 || !values.every((value) => typeof value === "string")) {
        return null;
    }
    return new Set(values).size == values.length ? [...(values as string[])] : null;
}

/**
 * The text form of a templated field whose JTD is a root `string` / `timestamp` (possibly nullable, with metadata), else
 * null: only such fields can be mapped in `textFields` (sync-core `TextFields.schema`).
 */
export function textFieldSchema(schema: unknown): { nullable: boolean; timestamp: boolean } | null {
    if (!isObject(schema) || Object.keys(schema).some((key) => !["type", "nullable", "metadata"].includes(key))) {
        return null;
    }
    if (schema.type !== "string" && schema.type !== "timestamp") {
        return null;
    }
    return { nullable: schema.nullable === true, timestamp: schema.type === "timestamp" };
}

// ------------------------------------------------------------------ native values (editor)

/** What a native field can carry */
export type NativeValueKind = "state" | "type" | "priority";

/**
 * The native fields that can carry the state, type or priority, best match first. The capabilities do not say what a
 * field means, so a state field is one with `closedValues` or a name like "status", and type / priority go by the name
 * (GitHub `type`, GitLab `issue_type`, Jira `issuetype` / `priority`). Read-only and integer fields never fit.
 */
export function suitableNativeFields(
    capabilities: MappingCapabilities | null | undefined,
    kind: NativeValueKind
): NativeFieldInfo[] {
    const exact: Record<NativeValueKind, string[]> = {
        state: ["status", "state"],
        type: ["type", "issuetype", "issue_type"],
        priority: ["priority"]
    };
    const pattern = { state: /status/i, type: /type/i, priority: /priority/i }[kind];
    const rank = (field: NativeFieldInfo) =>
        exact[kind].includes(lower(field.name))
            ? 0
            : kind == "state" && field.closedValues != undefined
              ? 1
              : pattern.test(field.name)
                ? 2
                : 3;
    return (capabilities?.nativeFields ?? [])
        .filter((field) => field.writable !== false && field.type != "int")
        .map((field) => ({ field, rank: rank(field) }))
        .filter((entry) => entry.rank < 3)
        .sort((a, b) => a.rank - b.rank)
        .map((entry) => entry.field);
}

/** The values of the IMS that stand for nothing in Gropius ([values]: entry id -> native value), in the IMS's order */
export function unmappedNativeValues(nativeValues: string[] | null, values: Record<string, string>): string[] {
    const mapped = new Set(Object.values(values));
    return (nativeValues ?? []).filter((value) => !mapped.has(value));
}

/** The values of native field [name] as text, null if the adapter does not report them (free text then) */
export function nativeFieldValues(
    capabilities: MappingCapabilities | null | undefined,
    name: string | null
): string[] | null {
    const values = capabilities?.nativeFields?.find((field) => field.name == name)?.values;
    return values == undefined ? null : values.map(String);
}

/**
 * Pairs entries and native values with equal names (ignoring case and surrounding spaces; the exact spelling wins). Only
 * entries without a value in [existing] are paired, so nothing is overwritten. With [distinct] (type, priority: a native
 * value may stand for one entry only) values that are already used are left out. Returns only the new pairs.
 */
export function pairByName(
    entries: readonly CatalogEntry[],
    nativeValues: readonly string[],
    existing: Record<string, string>,
    distinct = false
): Record<string, string> {
    const normal = (name: string) => lower(name.trim());
    const used = new Set(Object.values(existing));
    const pairs: Record<string, string> = {};
    for (const entry of entries) {
        if (own(existing, entry.id) || own(pairs, entry.id)) {
            continue;
        }
        const matches = nativeValues.filter((value) => normal(value) == normal(entry.name));
        const value = matches.find((match) => match == entry.name) ?? matches[0];
        if (value != undefined && !(distinct && used.has(value))) {
            pairs[entry.id] = value;
            used.add(value);
        }
    }
    return pairs;
}

/** Native statuses several states of [template] share: status -> states */
export function sharedStatuses(template: CatalogTemplate, values: Record<string, string>): Map<string, CatalogState[]> {
    const groups = new Map<string, CatalogState[]>();
    for (const state of template.states) {
        const value = own(values, state.id);
        if (value != undefined) {
            groups.set(value, [...(groups.get(value) ?? []), state]);
        }
    }
    return new Map([...groups].filter(([, states]) => states.length > 1));
}

/**
 * Returns a new stored mapping with state [stateId] on native status [status] (null = none). A `bucketDefaults` entry that
 * named this state for its previous status would be invalid then and is removed.
 */
export function withStateStatus(stored: StoredSyncMapping, stateId: string, status: string | null): StoredSyncMapping {
    const path = ["vocabulary", "state", "values", stateId];
    const profile = effectiveMapping(stored);
    const previous = own(profile?.vocabulary.state.values ?? {}, stateId);
    let result: StoredSyncMapping =
        status == null ? withoutMappingValue(stored, path) : withMappingValue(stored, path, status);
    if (previous != undefined && previous != status) {
        for (const [templateId, policy] of Object.entries(profile!.templates.policies)) {
            if (own(policy.bucketDefaults, previous) == stateId) {
                const entry = ["templates", "policies", templateId, "bucketDefaults", previous];
                result = withoutMappingValue(result, entry);
            }
        }
    }
    return result;
}

/**
 * Returns a new stored mapping with another state carrier. What only the native-status carrier may have (transition
 * rules, default states of statuses) is an error with the other carriers and removed when it is switched off.
 */
export function withStateCarrier(stored: StoredSyncMapping, carrier: StateCarrier): StoredSyncMapping {
    const profile = effectiveMapping(stored);
    let result: StoredSyncMapping = withMappingValue(stored, ["vocabulary", "state", "carrier"], carrier);
    if (profile?.vocabulary.state.carrier != "native-status" || carrier == "native-status") {
        return result;
    }
    result = withoutMappingValue(result, ["vocabulary", "state", "transitions"]);
    const statuses = new Set(Object.values(profile.vocabulary.state.values));
    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        const buckets = Object.values(policy.stateBuckets);
        for (const status of Object.keys(policy.bucketDefaults)) {
            if (statuses.has(status) && !buckets.includes(status)) {
                result = withoutMappingValue(result, ["templates", "policies", templateId, "bucketDefaults", status]);
            }
        }
    }
    return result;
}

// ------------------------------------------------------------------ keys and label names (sync-core KeyTable.kt)

/** Kinds of Gropius nodes with a native-visible key (sync-core `KeyKind`), as in the key table `"<kind>:<nodeId>"` */
export const keyKinds = [
    "trackable",
    "template",
    "state",
    "type",
    "priority",
    "assignmentType",
    "relationType"
] as const;
export type KeyKind = (typeof keyKinds)[number];

/** A key table: `"<kind>:<nodeId>"` -> key (sync state `mapping.keys`, the report's resolved vocabulary) */
export type KeyTable = Record<string, string>;

/** Longest slug part of a key (sync-core `Keys.MAX_SLUG`) */
const MAX_SLUG = 40;

function own<T>(map: Record<string, T>, key: string): T | undefined {
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function lower(value: string): string {
    return value.toLowerCase();
}

/**
 * The key the sync derives from a name (sync-core `Keys.slug`, design §2.5): NFKD, combining marks removed, lower
 * case, every run of characters outside `[a-z0-9-]` replaced by `-`, `-` trimmed at both ends, at most 40 characters
 * (trailing `-` trimmed again); empty -> [fallback]. Characters NFKD does not decompose (ß, æ, ø) are dropped, not
 * transliterated. Keys never change on a rename and get a hash suffix on a collision ([fillKeyTable]).
 */
export function slugKey(name: string, fallback = "x"): string {
    const plain = name.normalize("NFKD").replace(/\p{M}+/gu, "");
    const slug = plain
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_SLUG)
        .replace(/-+$/, "");
    return slug.length > 0 ? slug : fallback;
}

/** Slug of a node without usable characters in its name (sync-core `KeyKind.fallback`, e.g. `assignment-type`) */
export function keyFallback(kind: KeyKind): string {
    return slugKey(kind.replace(/([a-z])([A-Z])/g, "$1-$2"), "x");
}

/** First [length] hex characters of sha256(`<kind>:<nodeId>`) (sync-core `Keys.hash`) */
export function keyHash(kind: KeyKind, nodeId: string, length: number): string {
    return sha256Hex(`${kind}:${nodeId}`).slice(0, length);
}

/** Read access to a key table (sync-core `KeyTable`): keys per node, nodes per key (case-insensitive) */
class KeyIndex {
    private readonly byNode = new Map<KeyKind, Map<string, string>>();
    private readonly byKey = new Map<KeyKind, Map<string, string | null>>();

    constructor(readonly entries: KeyTable) {
        for (const kind of keyKinds) {
            this.byNode.set(kind, new Map());
            this.byKey.set(kind, new Map());
        }
        for (const [entry, key] of Object.entries(entries)) {
            const kind = keyKinds.find((candidate) => entry.startsWith(`${candidate}:`));
            if (kind != undefined) {
                this.byNode.get(kind)!.set(entry.slice(kind.length + 1), key);
            }
        }
        for (const [kind, nodes] of this.byNode) {
            const keys = this.byKey.get(kind)!;
            for (const [node, key] of nodes) {
                // ambiguous keys (a broken table) resolve to no node
                keys.set(lower(key), keys.has(lower(key)) ? null : node);
            }
        }
    }

    key(kind: KeyKind, nodeId: string): string | null {
        return this.byNode.get(kind)!.get(nodeId) ?? null;
    }

    /** Node id of [key] (case-insensitive), null if unknown or ambiguous */
    node(kind: KeyKind, key: string): string | null {
        return this.byKey.get(kind)!.get(lower(key)) ?? null;
    }

    /** node id -> key */
    keys(kind: KeyKind): Map<string, string> {
        return this.byNode.get(kind)!;
    }

    /** Keys used by more than one node of a kind (kinds in [keyKinds] order) */
    collisions(): [KeyKind, string[]][] {
        const result: [KeyKind, string[]][] = [];
        for (const kind of keyKinds) {
            const count = new Map<string, number>();
            for (const key of this.byNode.get(kind)!.values()) {
                count.set(lower(key), (count.get(lower(key)) ?? 0) + 1);
            }
            const duplicates = [...count.entries()].filter(([, n]) => n > 1).map(([key]) => key);
            if (duplicates.length > 0) {
                result.push([kind, duplicates]);
            }
        }
        return result;
    }
}

/** Aliases per key kind, node id -> label suffix (sync-core `ProjectionContext.aliasesOf`) */
export function mappingAliases(profile: MappingProfile): Partial<Record<KeyKind, Record<string, string>>> {
    return {
        trackable: profile.routing.components.aliases,
        type: profile.vocabulary.type.aliases,
        priority: profile.vocabulary.priority.aliases
    };
}

/**
 * The key table with keys for every catalog node that has none yet, as the sync fills it on first sight
 * (sync-core `KeyTable.fill`): new keys are `slug(name)`; if that is already used by another node of the kind or equals
 * an alias of another node of the kind (case-insensitive), `slug-<sha256(kind:id)[:6]>`, then `[:12]`. Nodes are
 * processed in node id order. Existing keys are never changed.
 */
export function fillKeyTable(
    catalog: MappingCatalog | undefined,
    existing: KeyTable = {},
    aliases: Partial<Record<KeyKind, Record<string, string>>> = {}
): KeyTable {
    const names = new Map<KeyKind, Map<string, string>>();
    const add = (kind: KeyKind, entry: CatalogEntry) => {
        let nodes = names.get(kind);
        if (nodes == undefined) {
            nodes = new Map();
            names.set(kind, nodes);
        }
        if (!nodes.has(entry.id)) {
            nodes.set(entry.id, entry.name);
        }
    };
    for (const trackable of [...(catalog?.trackables ?? []), ...(catalog?.scopeCandidates ?? [])]) {
        add("trackable", trackable);
    }
    for (const template of catalog?.templates ?? []) {
        add("template", template);
        template.states.forEach((entry) => add("state", entry));
        template.types.forEach((entry) => add("type", entry));
        template.priorities.forEach((entry) => add("priority", entry));
        template.assignmentTypes.forEach((entry) => add("assignmentType", entry));
        template.relationTypes.forEach((entry) => add("relationType", entry));
    }
    const index = new KeyIndex(existing);
    const result: KeyTable = { ...existing };
    for (const [kind, nodes] of names) {
        const keyed = index.keys(kind);
        const used = new Set([...keyed.values()].map(lower));
        const taken = Object.entries(aliases[kind] ?? {});
        for (const id of [...nodes.keys()].sort()) {
            if (keyed.has(id)) {
                continue;
            }
            const slug = slugKey(nodes.get(id)!, keyFallback(kind));
            // an alias of another node is taken (its own alias is not: the label is the same)
            const others = new Set(taken.filter(([node]) => node != id).map(([, alias]) => lower(alias)));
            const free = (candidate: string) => !used.has(lower(candidate)) && !others.has(lower(candidate));
            let key = slug;
            if (!free(key)) {
                key = `${slug}-${keyHash(kind, id, 6)}`;
            }
            if (!free(key)) {
                key = `${slug}-${keyHash(kind, id, 12)}`;
            }
            if (!free(key)) {
                key = `${slug}-${keyHash(kind, id, 64)}`;
            }
            used.add(lower(key));
            result[`${kind}:${id}`] = key;
        }
    }
    return result;
}

/** The key table the sync uses for [profile]: the known keys ([MappingContext.keys]) filled for the catalog */
export function mappingKeys(profile: MappingProfile, context: MappingContext = {}): KeyTable {
    return fillKeyTable(context.catalog, context.keys, mappingAliases(profile));
}

/** State keys do not depend on the profile's aliases: one filled table per context */
const stateKeyCache = new WeakMap<MappingContext, KeyIndex>();

/** The key of a state: from the filled key table, else (state not in the catalog) the slug of its name */
export function stateKey(context: MappingContext, state: CatalogEntry): string {
    let index = stateKeyCache.get(context);
    if (index == undefined) {
        index = new KeyIndex(fillKeyTable(context.catalog, context.keys));
        stateKeyCache.set(context, index);
    }
    return index.key("state", state.id) ?? slugKey(state.name, keyFallback("state"));
}

/**
 * The state label prefix as written (sync-core `LabelVocabulary.effectiveStatePrefix`): SCOPED on a platform with
 * `::` scopes (GitLab Premium) turns a trailing `/` into `::` (`workflow/` -> `workflow::`); everything else is
 * written as is (Gitea exclusive labels keep the name, the scope is the part before the last `/`).
 */
export function effectiveStatePrefix(prefix: string, style: LabelStyle, exclusiveLabelScopes?: string | null): string {
    if (style == "SCOPED" && exclusiveLabelScopes == "DOUBLE_COLON" && !prefix.endsWith("::")) {
        return `${prefix.endsWith("/") ? prefix.slice(0, -1) : prefix}::`;
    }
    return prefix;
}

/** Native label name of a projection label: prefix (for state labels: [effectiveStatePrefix]) + suffix */
export function labelName(
    prefix: string | null,
    suffix: string,
    style: LabelStyle = "PLAIN",
    exclusiveLabelScopes?: string | null
): string {
    return effectiveStatePrefix(prefix ?? "", style, exclusiveLabelScopes) + suffix;
}

/** Label-relevant parts of the mapping (sync-core `LabelVocabulary`) */
class Vocabulary {
    readonly routingPrefix: string | null;
    readonly statePrefix: string | null;
    readonly typePrefix: string | null;
    readonly priorityPrefix: string | null;
    readonly primaryId: string | null;

    constructor(
        readonly profile: MappingProfile,
        readonly catalog: MappingCatalog,
        readonly keys: KeyIndex,
        capabilities: MappingCapabilities | null | undefined
    ) {
        const v = profile.vocabulary;
        const routing = profile.routing.components;
        this.routingPrefix = routing.carrier == "label" ? routing.prefix : null;
        this.statePrefix =
            v.state.carrier == "label" && v.state.prefix != null
                ? effectiveStatePrefix(v.state.prefix, v.state.labelStyle, capabilities?.exclusiveLabelScopes)
                : null;
        this.typePrefix = v.type.carrier == "label" ? v.type.prefix : null;
        this.priorityPrefix = v.priority.carrier == "label" ? v.priority.prefix : null;
        this.primaryId = (catalog.trackables.find((entry) => entry.primary) ?? catalog.trackables[0])?.id ?? null;
    }

    routingSuffix(id: string): string | null {
        return own(this.profile.routing.components.aliases, id) ?? this.keys.key("trackable", id);
    }

    /** Routing label of scope trackable [id] (never for the primary) */
    routingLabel(id: string): string | null {
        if (this.routingPrefix == null || id == this.primaryId) {
            return null;
        }
        const suffix = this.routingSuffix(id);
        return suffix == null ? null : this.routingPrefix + suffix;
    }

    stateLabel(bucket: string): string | null {
        return this.statePrefix == null ? null : this.statePrefix + bucket;
    }

    typeLabel(id: string): string | null {
        const suffix = own(this.profile.vocabulary.type.aliases, id) ?? this.keys.key("type", id);
        return this.typePrefix == null || suffix == null ? null : this.typePrefix + suffix;
    }

    priorityLabel(id: string): string | null {
        const suffix = own(this.profile.vocabulary.priority.aliases, id) ?? this.keys.key("priority", id);
        return this.priorityPrefix == null || suffix == null ? null : this.priorityPrefix + suffix;
    }
}

/** Case-insensitive prefix test (sync-core `LabelVocabulary.startsWith`) */
function startsWithIgnoreCase(label: string, prefix: string): boolean {
    return label.length >= prefix.length && lower(label.slice(0, prefix.length)) == lower(prefix);
}

// ------------------------------------------------------------------ workflow (sync-core Workflow.kt)

function workflowBucket(stateId: string, policy: TemplatePolicy, keys: KeyIndex): string | null {
    return own(policy.stateBuckets, stateId) ?? (policy.autoStates ? keys.key("state", stateId) : null);
}

/** bucket -> state ids, in state order (states without a bucket are left out) */
function workflowBuckets(template: CatalogTemplate, policy: TemplatePolicy, keys: KeyIndex): Map<string, string[]> {
    const buckets = new Map<string, string[]>();
    for (const state of template.states) {
        const bucket = workflowBucket(state.id, policy, keys);
        if (bucket != null) {
            buckets.set(bucket, [...(buckets.get(bucket) ?? []), state.id]);
        }
    }
    return buckets;
}

/**
 * Default state of [bucket]: `bucketDefaults[bucket]`, else for an automatic bucket (not an explicit one) the state
 * whose key it is; null if none or if it is not in the bucket. So every explicit bucket needs a `bucketDefaults` entry.
 */
function workflowDefaultState(
    bucket: string,
    policy: TemplatePolicy,
    template: CatalogTemplate,
    keys: KeyIndex
): string | null {
    const automatic = policy.autoStates && !Object.values(policy.stateBuckets).includes(bucket);
    const state = own(policy.bucketDefaults, bucket) ?? (automatic ? keys.node("state", bucket) : null);
    if (state == null || !template.states.some((entry) => entry.id == state)) {
        return null;
    }
    return workflowBucket(state, policy, keys) == bucket ? state : null;
}

/**
 * Findings of sync-core `Workflow.validate` with their codes; paths relative to the policy (not escaped, as there).
 * [statuses]: state id -> native status with the native-status carrier (a status is the bucket of its states), else null
 */
function workflowFindings(
    policy: TemplatePolicy,
    template: CatalogTemplate,
    keys: KeyIndex,
    labelCarrier: boolean,
    statuses: Record<string, string> | null
): [string, string, string][] {
    const findings: [string, string, string][] = [];
    const states = new Map(template.states.map((state) => [state.id, state]));
    const notAState = (id: string) => `state ${id} is not a state of template ${template.id}`;
    const check = (path: string, id: string | null, open: boolean) => {
        const state = id == null ? undefined : states.get(id);
        if (id == null) {
            findings.push([path, "POLICY_INCOMPLETE", `${path.slice(1)} is required`]);
        } else if (state == undefined) {
            findings.push([path, "UNKNOWN_ID", notAState(id)]);
        } else if (state.open != open) {
            findings.push([path, "BUCKET_INVALID", `state ${state.name} must be ${open ? "open" : "closed"}`]);
        }
    };
    check("/initialState", policy.initialState, true);
    check("/closedState", policy.closedState, false);
    check("/reopenState", policy.reopenState, true);
    for (const id of Object.keys(policy.stateBuckets)) {
        if (!states.has(id)) {
            findings.push([`/stateBuckets/${id}`, "UNKNOWN_ID", notAState(id)]);
        }
    }
    const explicit = Object.values(policy.stateBuckets);
    const byStatus = new Map<string, CatalogState[]>();
    for (const state of template.states) {
        const status = own(statuses ?? {}, state.id);
        if (status != undefined) {
            byStatus.set(status, [...(byStatus.get(status) ?? []), state]);
        }
    }
    for (const [bucket, id] of Object.entries(policy.bucketDefaults)) {
        const path = `/bucketDefaults/${bucket}`;
        if (byStatus.has(bucket)) {
            if (!states.has(id)) {
                findings.push([path, "UNKNOWN_ID", notAState(id)]);
            } else if (own(statuses ?? {}, id) != bucket) {
                findings.push([path, "BUCKET_INVALID", "default state belongs to another status"]);
            }
        } else if (!explicit.includes(bucket) && !(policy.autoStates && keys.node("state", bucket) != null)) {
            findings.push([path, "BUCKET_INVALID", `bucket ${bucket} is not used`]);
        } else if (!states.has(id)) {
            findings.push([path, "UNKNOWN_ID", notAState(id)]);
        } else if (workflowBucket(id, policy, keys) != bucket) {
            findings.push([path, "BUCKET_INVALID", "default state belongs to another bucket"]);
        }
    }
    for (const [status, group] of byStatus) {
        if (group.length > 1 && own(policy.bucketDefaults, status) == undefined) {
            const names = group.map((state) => state.name).join(", ");
            findings.push([
                "/bucketDefaults",
                "BUCKET_INVALID",
                `choose a default state for status ${status} (${names})`
            ]);
        }
    }
    if (!labelCarrier) {
        return findings;
    }
    for (const state of template.states) {
        if (workflowBucket(state.id, policy, keys) == null) {
            findings.push([
                "/stateBuckets",
                "BUCKET_INVALID",
                `state ${state.name} (${state.id}) needs a bucket (autoStates is off)`
            ]);
        }
    }
    for (const [bucket, ids] of workflowBuckets(template, policy, keys)) {
        if (new Set(ids.map((id) => states.get(id)!.open)).size > 1) {
            findings.push(["/stateBuckets", "BUCKET_INVALID", `bucket ${bucket} mixes open and closed states`]);
        }
        if (workflowDefaultState(bucket, policy, template, keys) == null) {
            findings.push(["/bucketDefaults", "BUCKET_INVALID", `choose a default state for bucket ${bucket}`]);
        }
    }
    return findings;
}

/** The bucket (label suffix) of a state under a template policy, null if the state has none (an error) */
export function stateBucket(policy: TemplatePolicy, state: CatalogEntry, context: MappingContext): string | null {
    const explicit = own(policy.stateBuckets, state.id);
    if (explicit != undefined) {
        return explicit;
    }
    return policy.autoStates ? stateKey(context, state) : null;
}

// ------------------------------------------------------------------ label preview

export type MappingLabelKind = "trackable" | "state" | "bucket" | "type" | "priority" | "enumValue";

/** One projection label the profile produces */
export interface MappingLabel {
    kind: MappingLabelKind;
    /** Gropius node id (trackable, state, type, priority), null for buckets and enum values */
    nodeId: string | null;
    templateId: string | null;
    /** What the label stands for, for display (name of the node, bucket, `field = value`) */
    title: string;
    /** The suffix and where it comes from */
    suffix: string;
    suffixSource: "alias" | "key" | "expected-key" | "bucket" | "explicit";
    label: string;
    /** JSON pointer of the setting that produces the label */
    path: string;
}

function escapePointer(segment: string): string {
    return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

const EMPTY_CATALOG: MappingCatalog = { templates: [], trackables: [] };

/**
 * The projection labels of [profile], like the sync's managed labels (sync-core `LabelVocabulary.managedLabels`): in
 * creation order (routing labels of the scope trackables, then per template policy its state buckets, types,
 * priorities and enum labels), each case-insensitive name once in its first spelling (all occurrences with
 * `distinct: false`). Keys come from [mappingKeys]; a suffix from a key the report does not list yet is
 * "expected-key". Without a catalog the labels named by the profile itself (aliases, buckets, enum labels) are listed.
 */
export function mappingLabels(
    profile: MappingProfile,
    context: MappingContext = {},
    options: { distinct?: boolean } = {}
): MappingLabel[] {
    const distinct = options.distinct ?? true;
    const catalog = context.catalog ?? EMPTY_CATALOG;
    const keys = new KeyIndex(mappingKeys(profile, context));
    const vocabulary = new Vocabulary(profile, catalog, keys, context.capabilities);
    const reported = context.keys ?? {};
    const keySource = (kind: KeyKind, id: string) =>
        own(reported, `${kind}:${id}`) != undefined ? ("key" as const) : ("expected-key" as const);
    const labels: MappingLabel[] = [];
    const seen = new Set<string>();
    const add = (entry: MappingLabel) => {
        if (distinct && seen.has(lower(entry.label))) {
            return;
        }
        seen.add(lower(entry.label));
        labels.push(entry);
    };

    const routing = profile.routing.components;
    for (const trackable of catalog.trackables) {
        const label = vocabulary.routingLabel(trackable.id);
        if (label != null) {
            const alias = own(routing.aliases, trackable.id) != undefined;
            add({
                kind: "trackable",
                nodeId: trackable.id,
                templateId: null,
                title: trackable.name,
                suffix: label.slice(vocabulary.routingPrefix!.length),
                suffixSource: alias ? "alias" : keySource("trackable", trackable.id),
                label,
                path: `/routing/components/aliases/${escapePointer(trackable.id)}`
            });
        }
    }

    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        const template = catalog.templates.find((entry) => entry.id == templateId);
        if (template == undefined) {
            continue;
        }
        const base = `/templates/policies/${escapePointer(templateId)}`;
        for (const [bucket, stateIds] of workflowBuckets(template, policy, keys)) {
            const label = vocabulary.stateLabel(bucket);
            if (label == null) {
                continue;
            }
            const explicit = stateIds.find((id) => own(policy.stateBuckets, id) != undefined);
            const state = template.states.find((entry) => entry.id == stateIds[0])!;
            add({
                kind: explicit != undefined ? "bucket" : "state",
                nodeId: explicit != undefined ? null : state.id,
                templateId,
                title: explicit != undefined ? `bucket ${bucket}` : state.name,
                suffix: bucket,
                suffixSource: explicit != undefined ? "bucket" : keySource("state", state.id),
                label,
                path: explicit != undefined ? `${base}/stateBuckets/${escapePointer(explicit)}` : `${base}/autoStates`
            });
        }
        for (const kind of ["type", "priority"] as const) {
            const prefix = kind == "type" ? vocabulary.typePrefix : vocabulary.priorityPrefix;
            const aliases = profile.vocabulary[kind].aliases;
            for (const entry of kind == "type" ? template.types : template.priorities) {
                const label = kind == "type" ? vocabulary.typeLabel(entry.id) : vocabulary.priorityLabel(entry.id);
                if (label != null) {
                    add({
                        kind,
                        nodeId: entry.id,
                        templateId: null,
                        title: entry.name,
                        suffix: label.slice(prefix!.length),
                        suffixSource: own(aliases, entry.id) != undefined ? "alias" : keySource(kind, entry.id),
                        label,
                        path: `/vocabulary/${kind}/aliases/${escapePointer(entry.id)}`
                    });
                }
            }
        }
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            for (const [value, label] of Object.entries(mapping.labels)) {
                add(enumLabel(templateId, field, mapping, value, label));
            }
        }
    }

    if (context.catalog == undefined) {
        profileOnlyLabels(profile, vocabulary).forEach(add);
    }
    return labels;
}

function enumLabel(
    templateId: string,
    field: string,
    mapping: EnumFieldMapping,
    value: string,
    label: string
): MappingLabel {
    const prefix = mapping.labelPrefix ?? "";
    return {
        kind: "enumValue",
        nodeId: null,
        templateId,
        title: `${field} = ${value}`,
        suffix: label.startsWith(prefix) ? label.slice(prefix.length) : label,
        suffixSource: "explicit",
        label,
        path: `/templates/policies/${escapePointer(templateId)}/enumFields/${escapePointer(field)}/labels/${escapePointer(value)}`
    };
}

/** Without a catalog: the labels the profile names itself (aliases, explicit buckets, enum labels) */
function profileOnlyLabels(profile: MappingProfile, vocabulary: Vocabulary): MappingLabel[] {
    const labels: MappingLabel[] = [];
    if (vocabulary.routingPrefix != null) {
        for (const [id, alias] of Object.entries(profile.routing.components.aliases)) {
            labels.push({
                kind: "trackable",
                nodeId: id,
                templateId: null,
                title: id,
                suffix: alias,
                suffixSource: "alias",
                label: vocabulary.routingPrefix + alias,
                path: `/routing/components/aliases/${escapePointer(id)}`
            });
        }
    }
    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        for (const bucket of new Set(Object.values(policy.stateBuckets))) {
            const label = vocabulary.stateLabel(bucket);
            if (label != null) {
                labels.push({
                    kind: "bucket",
                    nodeId: null,
                    templateId,
                    title: `bucket ${bucket}`,
                    suffix: bucket,
                    suffixSource: "bucket",
                    label,
                    path: `/templates/policies/${escapePointer(templateId)}/stateBuckets`
                });
            }
        }
    }
    for (const kind of ["type", "priority"] as const) {
        const prefix = kind == "type" ? vocabulary.typePrefix : vocabulary.priorityPrefix;
        if (prefix == null) {
            continue;
        }
        for (const [id, alias] of Object.entries(profile.vocabulary[kind].aliases)) {
            labels.push({
                kind,
                nodeId: id,
                templateId: null,
                title: id,
                suffix: alias,
                suffixSource: "alias",
                label: prefix + alias,
                path: `/vocabulary/${kind}/aliases/${escapePointer(id)}`
            });
        }
    }
    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            for (const [value, label] of Object.entries(mapping.labels)) {
                labels.push(enumLabel(templateId, field, mapping, value, label));
            }
        }
    }
    return labels;
}

// ------------------------------------------------------------------ semantic checks (sync-core MappingValidator.kt)

export interface MappingValidation {
    errors: MappingIssue[];
    warnings: MappingIssue[];
}

/** Aliases and bucket names: letters, digits and hyphens, 1-64, starting with a letter or digit */
const ALIAS = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,63}$/;
/** Kotlin `Char.isWhitespace` (trim, isBlank) */
const KOTLIN_WHITESPACE = /[\p{Z}\t\n\u000B\f\r\u001C-\u001F]/u;
const ISO_CONTROL = /[\u0000-\u001F\u007F-\u009F]/;

function kotlinTrimStart(value: string): string {
    let i = 0;
    while (i < value.length && KOTLIN_WHITESPACE.test(value[i])) {
        i++;
    }
    return value.slice(i);
}

function kotlinTrim(value: string): string {
    let end = value.length;
    while (end > 0 && KOTLIN_WHITESPACE.test(value[end - 1])) {
        end--;
    }
    return kotlinTrimStart(value.slice(0, end));
}

/** True if the profile projects any vocabulary (then issues of templates without policy are held) */
export function mapsVocabulary(profile: MappingProfile): boolean {
    const v = profile.vocabulary;
    return (
        v.state.carrier != "none" ||
        v.type.carrier != "none" ||
        v.priority.carrier != "none" ||
        profile.section.mode == "ON" ||
        Object.keys(profile.templates.policies).length > 0
    );
}

/**
 * Semantic checks of a structurally valid profile, a port of the engine's `DefaultMappingValidator` (sync-core
 * MappingValidator.kt; same codes, JSON pointers and order, checked by the shared `mapping-vectors.json`). The keys are
 * [MappingContext.keys] filled for the catalog ([mappingKeys]). Parts of the context the editor does not know are not
 * checked: without a catalog no catalog lookups (only the labels the profile names), without capabilities no
 * capability checks (label length then defaults to [DEFAULT_LABEL_NAME_MAX_LENGTH], like the engine's). Errors block
 * the project (MAPPING_INVALID) in the engine; warnings are degradations. The engine's verdict in the report wins.
 */
export function validateMapping(profile: MappingProfile, context: MappingContext = {}): MappingValidation {
    const errors: MappingIssue[] = [];
    const warnings: MappingIssue[] = [];
    const error = (path: string, code: string, message: string) => errors.push({ path, code, message });
    const warn = (path: string, code: string, message: string) => warnings.push({ path, code, message });

    const knownCatalog = context.catalog != undefined;
    const catalog = context.catalog ?? EMPTY_CATALOG;
    const caps = context.capabilities ?? undefined;
    const knownCaps = caps != undefined;
    const forbidden = forbiddenChars(caps);
    const scopes = caps?.exclusiveLabelScopes ?? "NONE";
    const linkKinds = caps?.linkKinds ?? [];
    const maxLength = caps?.labelNameMaxLength ?? DEFAULT_LABEL_NAME_MAX_LENGTH;
    const templates = new Map(catalog.templates.map((template) => [template.id, template]));
    const keys = new KeyIndex(mappingKeys(profile, context));
    const vocabulary = new Vocabulary(profile, catalog, keys, caps);
    /** Every generated label (lower case) -> the namespace that produced it */
    const generated = new Map<string, string>();
    const v = profile.vocabulary;

    // ---------------------------------------------------------------- helpers

    const labelProblem = (name: string): [string, string] | null => {
        if (kotlinTrim(name).length == 0 || name != kotlinTrim(name)) {
            return ["LABEL_INVALID", `label '${name}' is blank or has surrounding whitespace`];
        }
        if (ISO_CONTROL.test(name)) {
            return ["LABEL_INVALID", `label '${name}' contains control characters`];
        }
        if (forbidden.some((char) => name.includes(char))) {
            return [
                "LABEL_INVALID",
                `label '${name}' contains a character the platform forbids (${forbidden.join("")})`
            ];
        }
        if (name.length > maxLength) {
            return [
                "LABEL_TOO_LONG",
                `label '${name}' is longer than ${maxLength} characters; set a shorter alias / bucket`
            ];
        }
        return null;
    };

    /** Checks a generated label; [owner] = namespace that may produce the same label several times */
    const label = (path: string, name: string | null, owner: string = path, checkName = true) => {
        if (name == null) {
            return;
        }
        const problem = checkName ? labelProblem(name) : null;
        if (problem != null) {
            error(path, problem[0], problem[1]);
        }
        const previous = generated.get(lower(name));
        if (previous == undefined) {
            generated.set(lower(name), owner);
        } else if (previous != owner) {
            error(path, "LABEL_COLLISION", `label '${name}' is also produced by ${previous}`);
        }
    };

    const prefix = (path: string, value: string | null) => {
        if (value == null) {
            error(path, "PREFIX_INVALID", "a label carrier needs a prefix");
        } else if (
            kotlinTrim(value).length == 0 ||
            value != kotlinTrimStart(value) ||
            ISO_CONTROL.test(value) ||
            forbidden.some((char) => value.includes(char))
        ) {
            error(path, "PREFIX_INVALID", `invalid label prefix '${value}'`);
        } else if (value.length >= maxLength) {
            error(path, "LABEL_TOO_LONG", `prefix '${value}' leaves no room for a label suffix`);
        }
    };

    /** Aliases unique per kind (case-insensitive), valid, and never equal to another entry's key */
    const aliasSet = (path: string, kind: KeyKind, aliases: Record<string, string>) => {
        for (const [id, alias] of Object.entries(aliases)) {
            if (!ALIAS.test(alias)) {
                error(
                    `${path}/${escapePointer(id)}`,
                    "ALIAS_INVALID",
                    `alias '${alias}' must contain letters, digits and hyphens (1-64 characters, starting with a letter or digit)`
                );
            }
        }
        const count = new Map<string, number>();
        Object.values(aliases).forEach((alias) => count.set(lower(alias), (count.get(lower(alias)) ?? 0) + 1));
        for (const [alias, n] of count) {
            if (n > 1) {
                error(path, "ALIAS_COLLISION", `alias '${alias}' is used twice`);
            }
        }
        for (const [id, alias] of Object.entries(aliases)) {
            const owner = keys.node(kind, alias);
            if (owner != null && owner != id) {
                error(
                    `${path}/${escapePointer(id)}`,
                    "ALIAS_COLLISION",
                    `alias '${alias}' equals the key of another ${kind} (${owner})`
                );
            }
        }
    };

    /** The native field [name]; null (after reporting why) if unusable, or if the capabilities are unknown */
    const nativeField = (path: string, name: string | null): NativeFieldInfo | null => {
        if (name == null) {
            error(path, "NATIVE_FIELD_INVALID", "a native carrier needs a field");
            return null;
        }
        if (!knownCaps) {
            return null;
        }
        const descriptor = (caps.nativeFields ?? []).find((field) => field.name == name);
        if (descriptor == undefined) {
            error(path, "CARRIER_UNSUPPORTED", `the adapter has no native field '${name}'`);
            return null;
        }
        if (descriptor.writable === false) {
            error(path, "CARRIER_UNSUPPORTED", `native field '${name}' is read only`);
            return null;
        }
        return descriptor;
    };

    // ---------------------------------------------------------------- key table

    for (const [kind, duplicates] of keys.collisions()) {
        error("", "KEY_COLLISION", `key table: ${kind} keys used twice: ${duplicates.join(", ")}`);
    }

    // ---------------------------------------------------------------- routing

    const routing = profile.routing.components;
    if (routing.carrier == "native-component") {
        error(
            "/routing/components/carrier",
            "CARRIER_UNSUPPORTED",
            "native-component routing is not supported by this adapter"
        );
    } else if (routing.carrier == "label") {
        const path = "/routing/components";
        prefix(`${path}/prefix`, routing.prefix);
        const inScope = new Set(catalog.trackables.map((entry) => entry.id));
        for (const id of Object.keys(routing.aliases)) {
            if (knownCatalog && !inScope.has(id)) {
                warn(
                    `${path}/aliases/${escapePointer(id)}`,
                    "UNKNOWN_TRACKABLE",
                    `trackable ${id} is not in the sync scope`
                );
            }
        }
        aliasSet(`${path}/aliases`, "trackable", routing.aliases);
        for (const trackable of catalog.trackables) {
            label(`${path}/aliases/${escapePointer(trackable.id)}`, vocabulary.routingLabel(trackable.id));
        }
        if (knownCatalog && !profile.routing.keepOnPrimary && !catalog.trackables.some((entry) => entry.primary)) {
            warn("/routing/keepOnPrimary", "UNKNOWN_TRACKABLE", "no primary trackable in the catalog");
        }
    }

    // ---------------------------------------------------------------- templates

    const policies = profile.templates.policies;
    const defaultTemplate = profile.templates.default;
    if (defaultTemplate != null) {
        const template = templates.get(defaultTemplate);
        if (knownCatalog && template == undefined) {
            error("/templates/default", "UNKNOWN_ID", `template ${defaultTemplate} is not in the catalog`);
        } else if (template?.abstract) {
            error("/templates/default", "TEMPLATE_ABSTRACT", `template ${template.name} is abstract`);
        } else if (mapsVocabulary(profile) && own(policies, defaultTemplate) == undefined) {
            error("/templates/default", "POLICY_INCOMPLETE", "the default template needs a policy");
        }
    }
    const templateNativeUse = new Map<string, string[]>();
    /** Native field -> templated field of its first text mapping */
    const templateTextUse = new Map<string, string>();
    for (const [id, policy] of Object.entries(policies)) {
        const path = `/templates/policies/${escapePointer(id)}`;
        const template = templates.get(id);
        if (template == undefined) {
            if (knownCatalog) {
                warn(path, "UNKNOWN_TEMPLATE", `template ${id} is not in the catalog (policy ignored)`);
            }
            continue;
        }
        if (template.abstract) {
            warn(path, "TEMPLATE_ABSTRACT", `template ${template.name} is abstract (no issue can use it)`);
        }
        validatePolicy(path, template, policy);
    }
    for (const [field, users] of templateNativeUse) {
        if (users.length > 1) {
            error(
                users[1],
                "NATIVE_FIELD_SHARED",
                `native field ${field} is used by more than one carrier (${users.join(", ")})`
            );
        }
    }
    if (mapsVocabulary(profile)) {
        for (const template of catalog.templates) {
            if (template.inUse && !template.abstract && own(policies, template.id) == undefined) {
                warn(
                    "/templates/policies",
                    "TEMPLATE_UNMAPPED",
                    `template ${template.name} (${template.id}) is in use but has no policy: its issues are held`
                );
            }
        }
    }

    function validatePolicy(path: string, template: CatalogTemplate, policy: TemplatePolicy) {
        if (policy.defaultType == null) {
            error(`${path}/defaultType`, "POLICY_INCOMPLETE", "defaultType is required");
        } else if (!template.types.some((type) => type.id == policy.defaultType)) {
            error(
                `${path}/defaultType`,
                "UNKNOWN_ID",
                `type ${policy.defaultType} is not a type of template ${template.name}`
            );
        }
        const labelCarrier = v.state.carrier == "label";
        const statuses = v.state.carrier == "native-status" ? v.state.values : null;
        for (const [sub, code, message] of workflowFindings(policy, template, keys, labelCarrier, statuses)) {
            error(path + sub, code, message);
        }
        for (const bucket of new Set(Object.values(policy.stateBuckets))) {
            if (!ALIAS.test(bucket)) {
                error(
                    `${path}/stateBuckets`,
                    "ALIAS_INVALID",
                    `bucket name '${bucket}' must contain letters, digits and hyphens (1-64)`
                );
            }
        }
        if (labelCarrier) {
            // an automatic bucket (state key) must not coincide with an explicit bucket name
            const explicit = new Set(Object.values(policy.stateBuckets).map(lower));
            for (const state of template.states) {
                const key = keys.key("state", state.id);
                if (own(policy.stateBuckets, state.id) == undefined && policy.autoStates && key != null) {
                    if (explicit.has(lower(key))) {
                        error(
                            `${path}/stateBuckets`,
                            "BUCKET_INVALID",
                            `state ${state.name} (key ${key}) collides with an explicit bucket of the same name`
                        );
                    }
                }
            }
            if (v.state.labelStyle == "SCOPED" && scopes == "EXCLUSIVE_FLAG") {
                for (const bucket of workflowBuckets(template, policy, keys).keys()) {
                    if (bucket.includes("/")) {
                        error(
                            `${path}/stateBuckets`,
                            "BUCKET_INVALID",
                            `bucket '${bucket}' must not contain '/' with exclusive labels`
                        );
                    }
                }
            }
            // the same bucket name in several templates is the same label by design
            for (const bucket of workflowBuckets(template, policy, keys).keys()) {
                label(`${path}/stateBuckets`, vocabulary.stateLabel(bucket), "/vocabulary/state");
            }
        }
        for (const name of Object.keys(policy.requiredFields)) {
            if (own(template.fieldSpecs, name) == undefined) {
                error(
                    `${path}/requiredFields/${escapePointer(name)}`,
                    "FIELD_UNKNOWN",
                    `template ${template.name} has no field '${name}'`
                );
            }
        }
        const role = policy.nativeAssignee.role;
        if (role != null && !template.assignmentTypes.some((entry) => entry.id == role)) {
            error(
                `${path}/nativeAssignee/role`,
                "UNKNOWN_ID",
                `assignment type ${role} is not an assignment type of template ${template.name}`
            );
        }
        if (policy.nativeAssignee.mode == "ALL" && caps?.maxAssignees == 1) {
            warn(
                `${path}/nativeAssignee/mode`,
                "ASSIGNEE_DEGRADED",
                "the platform keeps one assignee: ALL is projected as PRIMARY"
            );
        }
        // enum fields
        const prefixes: [string, string][] = [];
        for (const [name, mapping] of Object.entries(policy.enumFields)) {
            const fieldPath = `${path}/enumFields/${escapePointer(name)}`;
            if (own(template.fieldSpecs, name) == undefined) {
                error(fieldPath, "FIELD_UNKNOWN", `template ${template.name} has no field '${name}'`);
                continue;
            }
            const values = enumFieldValues(template.fieldSpecs[name]);
            if (values == null) {
                error(fieldPath, "ENUM_FIELD_INVALID", `field '${name}' must have a root string-enum schema`);
                continue;
            }
            const sameValues = (keys: string[]) =>
                new Set(keys).size == new Set(values).size && keys.every((key) => values.includes(key));
            if (Object.keys(mapping.labels).length > 0 || mapping.labelPrefix != null) {
                const labelPrefix = mapping.labelPrefix;
                if (labelPrefix == null || !labelPrefix.endsWith("/") || labelPrefix.length < 2) {
                    error(
                        `${fieldPath}/labelPrefix`,
                        "PREFIX_INVALID",
                        "enum label prefix must end with '/' (e.g. 'effort/')"
                    );
                } else {
                    prefix(`${fieldPath}/labelPrefix`, labelPrefix);
                }
                if (!sameValues(Object.keys(mapping.labels))) {
                    error(
                        `${fieldPath}/labels`,
                        "ENUM_MAPPING_INCOMPLETE",
                        `labels must cover exactly the field's values [${values.join(", ")}]`
                    );
                }
                const count = new Map<string, number>();
                Object.values(mapping.labels).forEach((l) => count.set(lower(l), (count.get(lower(l)) ?? 0) + 1));
                for (const [l, n] of count) {
                    if (n > 1) {
                        error(`${fieldPath}/labels`, "LABEL_COLLISION", `label '${l}' is used twice`);
                    }
                }
                for (const [value, l] of Object.entries(mapping.labels)) {
                    const valuePath = `${fieldPath}/labels/${escapePointer(value)}`;
                    if (
                        labelPrefix != null &&
                        !(startsWithIgnoreCase(l, labelPrefix) && l.length > labelPrefix.length)
                    ) {
                        error(valuePath, "PREFIX_INVALID", `label '${l}' must start with '${labelPrefix}'`);
                    }
                    const problem = labelProblem(l);
                    if (problem != null) {
                        error(valuePath, problem[0], problem[1]);
                    }
                }
                if (labelPrefix != null) {
                    prefixes.push([labelPrefix, fieldPath]);
                }
            }
            const native = mapping.native;
            if (native != null) {
                templateNativeUse.set(native.field, [
                    ...(templateNativeUse.get(native.field) ?? []),
                    `${fieldPath}/native`
                ]);
                const descriptor = nativeField(`${fieldPath}/native`, native.field);
                if (descriptor != null) {
                    validateEnumNativeValues(`${fieldPath}/native`, native, values, descriptor);
                }
            }
        }
        // enum prefixes must not overlap within a template (identical prefixes across templates are fine)
        for (let i = 0; i < prefixes.length; i++) {
            for (let j = i + 1; j < prefixes.length; j++) {
                const [a, pathA] = prefixes[i];
                const [b] = prefixes[j];
                if (startsWithIgnoreCase(a, b) || startsWithIgnoreCase(b, a)) {
                    error(pathA, "PREFIX_OVERLAP", `enum label prefixes '${a}' and '${b}' overlap`);
                }
            }
        }
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            for (const l of Object.values(mapping.labels)) {
                label(
                    `${path}/enumFields/${escapePointer(field)}`,
                    l,
                    `enum:${lower(mapping.labelPrefix ?? field)}`,
                    false
                );
            }
        }
        validateTextFields(path, template, policy);
    }

    function validateTextFields(path: string, template: CatalogTemplate, policy: TemplatePolicy) {
        for (const [name, mapping] of Object.entries(policy.textFields)) {
            const fieldPath = `${path}/textFields/${escapePointer(name)}`;
            if (own(template.fieldSpecs, name) == undefined) {
                error(fieldPath, "FIELD_UNKNOWN", `template ${template.name} has no field '${name}'`);
                continue;
            }
            if (textFieldSchema(template.fieldSpecs[name]) == null) {
                error(fieldPath, "TEXT_FIELD_INVALID", `field '${name}' must have a root string schema without enum`);
                continue;
            }
            // the same field of several templates may share its native field (an issue has one template)
            const first = templateTextUse.get(mapping.native);
            if (first == undefined) {
                templateTextUse.set(mapping.native, name);
            }
            if (first != name) {
                templateNativeUse.set(mapping.native, [
                    ...(templateNativeUse.get(mapping.native) ?? []),
                    `${fieldPath}/native`
                ]);
            }
            const descriptor = nativeField(`${fieldPath}/native`, mapping.native);
            if (descriptor != null && descriptor.type != "string") {
                error(
                    `${fieldPath}/native`,
                    "NATIVE_FIELD_INVALID",
                    `native field ${descriptor.name} is no text field (${descriptor.type})`
                );
            }
        }
    }

    function validateEnumNativeValues(
        path: string,
        native: NativeFieldMapping,
        values: string[],
        descriptor: NativeFieldInfo
    ) {
        const mapped = Object.keys(native.values);
        if (new Set(mapped).size != new Set(values).size || !mapped.every((key) => values.includes(key))) {
            error(
                `${path}/values`,
                "ENUM_MAPPING_INCOMPLETE",
                `native values must cover exactly the field's values [${values.join(", ")}]`
            );
        }
        const nativeValues = Object.values(native.values);
        if (new Set(nativeValues.map((value) => String(value))).size != nativeValues.length) {
            error(`${path}/values`, "NATIVE_FIELD_INVALID", "native values must be distinct");
        }
        for (const [value, nativeValue] of Object.entries(native.values)) {
            const ok =
                descriptor.type == "int"
                    ? typeof nativeValue === "number" && Number.isSafeInteger(nativeValue) && nativeValue >= 0
                    : descriptor.type == "string"
                      ? typeof nativeValue === "string"
                      : typeof nativeValue === "string" &&
                        (descriptor.values == null || descriptor.values.map(String).includes(nativeValue));
            if (!ok) {
                error(
                    `${path}/values/${escapePointer(value)}`,
                    "NATIVE_FIELD_INVALID",
                    `invalid ${descriptor.type ?? "enum"} value ${JSON.stringify(nativeValue)} for native field ${descriptor.name}` +
                        (descriptor.type == "int" ? " (non-negative integers)" : "")
                );
            }
        }
    }

    // ---------------------------------------------------------------- vocabulary

    const vocabularyNativeUse = new Map<string, string>();
    for (const policy of Object.values(policies)) {
        for (const mapping of Object.values(policy.enumFields)) {
            if (mapping.native != null) {
                vocabularyNativeUse.set(mapping.native.field, "/templates");
            }
        }
        for (const mapping of Object.values(policy.textFields)) {
            vocabularyNativeUse.set(mapping.native, "/templates");
        }
    }
    const mapped = Object.keys(policies)
        .map((id) => templates.get(id))
        .filter((template): template is CatalogTemplate => template != undefined);
    const nativeCarrier = (
        path: string,
        field: string | null,
        values: Record<string, string>,
        ids: Set<string>,
        what: string
    ) => {
        const descriptor = nativeField(`${path}/field`, field);
        if (descriptor == null) {
            return;
        }
        const user = vocabularyNativeUse.get(descriptor.name);
        if (user != undefined) {
            error(`${path}/field`, "NATIVE_FIELD_SHARED", `native field ${descriptor.name} is already used by ${user}`);
        }
        vocabularyNativeUse.set(descriptor.name, path);
        if (descriptor.type == "int") {
            error(`${path}/field`, "NATIVE_FIELD_INVALID", `native field ${descriptor.name} is an integer field`);
        }
        for (const [id, nativeValue] of Object.entries(values)) {
            if (knownCatalog && !ids.has(id)) {
                error(`${path}/values/${escapePointer(id)}`, "UNKNOWN_ID", `${what} ${id} is not in the catalog`);
            }
            if (
                descriptor.type == "enum" &&
                descriptor.values != null &&
                !descriptor.values.map(String).includes(nativeValue)
            ) {
                error(
                    `${path}/values/${escapePointer(id)}`,
                    "NATIVE_FIELD_INVALID",
                    `'${nativeValue}' is not a value of native field ${descriptor.name}`
                );
            }
        }
        // states may share a status, see workflowFindings and validateStatuses
        const states = what == "state";
        const count = new Map<string, number>();
        Object.values(values).forEach((value) => count.set(value, (count.get(value) ?? 0) + 1));
        for (const [value, n] of count) {
            if (n > 1 && !states) {
                error(`${path}/values`, "NATIVE_FIELD_INVALID", `native value '${value}' is used twice`);
            }
        }
        const missing = [...ids].filter((id) => own(values, id) == undefined);
        if (knownCatalog && missing.length > 0) {
            warn(
                `${path}/values`,
                "NATIVE_VALUE_MISSING",
                states
                    ? (missing.length == 1
                          ? "1 state without native value is never written"
                          : `${missing.length} states without native value are never written`) +
                          ": the issue keeps its native status and the state is held"
                    : missing.length == 1
                      ? `1 ${what} without native value stays in the section / labels only`
                      : `${missing.length} ${what == "type" ? "types" : "priorities"} without native value stay in the ` +
                        "section / labels only"
            );
        }
    };
    /** Open / closed against the native statuses, and the transition rules (native-status carrier) */
    const validateStatuses = () => {
        const s = v.state;
        const descriptor = (caps?.nativeFields ?? []).find((field) => field.name == s.field);
        const known = (status: string) =>
            descriptor?.values == undefined || descriptor.values.map(String).includes(status);
        const states = new Map(mapped.flatMap((template) => template.states.map((state) => [state.id, state])));
        const used = new Map<string, CatalogState[]>();
        for (const state of states.values()) {
            const status = own(s.values, state.id);
            if (status != undefined) {
                used.set(status, [...(used.get(status) ?? []), state]);
            }
        }
        for (const [status, group] of used) {
            const closed = descriptor?.closedValues?.includes(status);
            if (closed != undefined) {
                for (const state of group.filter((entry) => entry.open == closed)) {
                    error(
                        `/vocabulary/state/values/${escapePointer(state.id)}`,
                        "STATUS_OPEN_MISMATCH",
                        `state ${state.name} is ${state.open ? "open" : "closed"}, but status '${status}' counts as ${closed ? "closed" : "open"}`
                    );
                }
            } else if (new Set(group.map((state) => state.open)).size > 1) {
                error(
                    "/vocabulary/state/values",
                    "STATUS_OPEN_MISMATCH",
                    `status '${status}' mixes open and closed states (${group.map((state) => state.name).join(", ")})`
                );
            }
        }
        for (const [target, rule] of Object.entries(s.transitions)) {
            const path = `/vocabulary/state/transitions/${escapePointer(target)}`;
            if (!known(target)) {
                error(path, "TRANSITION_INVALID", `'${target}' is not a status of native field ${s.field}`);
            } else if (knownCatalog && !used.has(target)) {
                warn(path, "TRANSITION_INVALID", `no state is mapped to status '${target}': the rule is not used`);
            }
            rule.via.forEach((step, index) => {
                const problem =
                    step == target
                        ? `the way to '${target}' must not lead through '${target}'`
                        : rule.via.indexOf(step) < index
                          ? `the way to '${target}' leads through '${step}' twice`
                          : kotlinTrim(step).length == 0 || !known(step)
                            ? `'${step}' is not a status of native field ${s.field}`
                            : null;
                if (problem != null) {
                    error(`${path}/via/${index}`, "TRANSITION_INVALID", problem);
                }
            });
            for (const [name, value] of Object.entries(rule.fields)) {
                if (kotlinTrim(name).length == 0 || value === null) {
                    error(
                        `${path}/fields/${escapePointer(name)}`,
                        "TRANSITION_INVALID",
                        "a transition field needs a name and a value"
                    );
                }
            }
        }
    };
    const idsOf = (list: (template: CatalogTemplate) => CatalogEntry[]) =>
        new Set(mapped.flatMap((template) => list(template).map((entry) => entry.id)));

    // state
    if (v.state.carrier == "label") {
        prefix("/vocabulary/state/prefix", v.state.prefix);
        if (v.state.labelStyle == "SCOPED" && knownCaps) {
            if (scopes == "EXCLUSIVE_FLAG") {
                if (!v.state.prefix?.endsWith("/")) {
                    error(
                        "/vocabulary/state/prefix",
                        "PREFIX_INVALID",
                        "exclusive labels need a prefix ending with '/' (the scope)"
                    );
                }
            } else if (scopes != "DOUBLE_COLON") {
                error(
                    "/vocabulary/state/labelStyle",
                    "CARRIER_UNSUPPORTED",
                    "the platform has no exclusive label scopes: use PLAIN"
                );
            }
        }
    } else if (v.state.carrier == "native-status") {
        nativeCarrier(
            "/vocabulary/state",
            v.state.field,
            v.state.values,
            idsOf((t) => t.states),
            "state"
        );
        validateStatuses();
    }
    if (v.state.carrier != "native-status" && Object.keys(v.state.transitions).length > 0) {
        error("/vocabulary/state/transitions", "TRANSITION_INVALID", "transition rules need the native-status carrier");
    }
    // type
    const typeIds = new Set(catalog.templates.flatMap((template) => template.types.map((entry) => entry.id)));
    if (v.type.carrier == "label") {
        prefix("/vocabulary/type/prefix", v.type.prefix);
        for (const id of Object.keys(v.type.aliases)) {
            if (knownCatalog && !typeIds.has(id)) {
                warn(`/vocabulary/type/aliases/${escapePointer(id)}`, "UNKNOWN_ID", `type ${id} is not in the catalog`);
            }
        }
        aliasSet("/vocabulary/type/aliases", "type", v.type.aliases);
        for (const id of idsOf((t) => t.types)) {
            label(`/vocabulary/type/aliases/${escapePointer(id)}`, vocabulary.typeLabel(id));
        }
    } else if (v.type.carrier == "native-type") {
        nativeCarrier(
            "/vocabulary/type",
            v.type.field,
            v.type.values,
            idsOf((t) => t.types),
            "type"
        );
    }
    if (v.type.carrier != "label" && Object.keys(v.type.aliases).length > 0) {
        aliasSet("/vocabulary/type/aliases", "type", v.type.aliases);
    }
    // priority
    const priorityIds = new Set(catalog.templates.flatMap((template) => template.priorities.map((entry) => entry.id)));
    if (v.priority.carrier == "label") {
        prefix("/vocabulary/priority/prefix", v.priority.prefix);
        for (const id of Object.keys(v.priority.aliases)) {
            if (knownCatalog && !priorityIds.has(id)) {
                warn(
                    `/vocabulary/priority/aliases/${escapePointer(id)}`,
                    "UNKNOWN_ID",
                    `priority ${id} is not in the catalog`
                );
            }
        }
        aliasSet("/vocabulary/priority/aliases", "priority", v.priority.aliases);
        for (const id of idsOf((t) => t.priorities)) {
            label(`/vocabulary/priority/aliases/${escapePointer(id)}`, vocabulary.priorityLabel(id));
        }
    } else if (v.priority.carrier == "native-priority") {
        nativeCarrier(
            "/vocabulary/priority",
            v.priority.field,
            v.priority.values,
            idsOf((t) => t.priorities),
            "priority"
        );
    }

    // ---------------------------------------------------------------- relations

    const relations = profile.relations;
    const relationTypes = new Set(
        catalog.templates.flatMap((template) => template.relationTypes.map((entry) => entry.id))
    );
    if (relations.mode == "OFF") {
        if (relations.byType.length > 0) {
            warn("/relations/byType", "RELATIONS_DEGRADED", "rules are ignored while mode is OFF");
        }
    } else if (relations.mode == "ALL_AS_LINK") {
        if (relations.link != "RELATES") {
            error("/relations/link", "RELATION_RULE_INVALID", "ALL_AS_LINK needs the symmetric kind RELATES");
        } else if (knownCaps && !linkKinds.includes(relations.link)) {
            warn(
                "/relations/link",
                "RELATIONS_DEGRADED",
                `the platform has no ${relations.link} links: relations stay in the section (mode degrades to OFF)`
            );
        }
    } else {
        if (relations.byType.length == 0) {
            warn("/relations/byType", "RELATIONS_DEGRADED", "BY_TYPE without rules");
        }
        const ruleCount = new Map<string, number>();
        relations.byType.forEach((rule) => ruleCount.set(rule.type, (ruleCount.get(rule.type) ?? 0) + 1));
        for (const [type, n] of ruleCount) {
            if (n > 1) {
                error("/relations/byType", "RELATION_RULE_INVALID", `relation type ${type} has two rules`);
            }
        }
        relations.byType.forEach((rule, index) => {
            const path = `/relations/byType/${index}`;
            if (knownCatalog && !relationTypes.has(rule.type)) {
                error(`${path}/type`, "UNKNOWN_ID", `relation type ${rule.type} is not in the catalog`);
            }
            if (rule.native == "OTHER") {
                error(`${path}/native`, "RELATION_RULE_INVALID", "OTHER links are read only");
            } else if (knownCaps && !linkKinds.includes(rule.native)) {
                warn(
                    `${path}/native`,
                    "RELATIONS_DEGRADED",
                    `the platform has no ${rule.native} links: this rule stays in the section`
                );
            }
            if (rule.native == "RELATES" && rule.reverse) {
                warn(`${path}/reverse`, "RELATION_RULE_INVALID", "reverse has no effect on symmetric links");
            }
        });
        if (relations.importUntyped && knownCaps) {
            const kindCount = new Map<string, number>();
            relations.byType
                .filter((rule) => linkKinds.includes(rule.native))
                .forEach((rule) => kindCount.set(rule.native, (kindCount.get(rule.native) ?? 0) + 1));
            for (const [kind, n] of kindCount) {
                if (n > 1) {
                    warn(
                        "/relations/importUntyped",
                        "RELATION_RULE_INVALID",
                        `several rules use ${kind}: new native ${kind} links are not imported (ambiguous type)`
                    );
                }
            }
        }
    }

    // ---------------------------------------------------------------- section

    if (profile.section.mode == "ON" && knownCaps && (caps.structuredCarrier ?? "BODY_SECTION") != "BODY_SECTION") {
        warn(
            "/section/mode",
            "SECTION_UNSUPPORTED",
            "the platform has no body section carrier: section-carried values stay in Gropius"
        );
    }

    // ---------------------------------------------------------------- labels

    // reserved prefixes must not overlap each other (except identical enum prefixes of different templates)
    const carriers: [string, string][] = [];
    const addCarrier = (value: string | null, path: string) => {
        if (value != null) {
            carriers.push([value, path]);
        }
    };
    addCarrier(vocabulary.routingPrefix, "/routing/components/prefix");
    addCarrier(vocabulary.statePrefix, "/vocabulary/state/prefix");
    addCarrier(vocabulary.typePrefix, "/vocabulary/type/prefix");
    addCarrier(vocabulary.priorityPrefix, "/vocabulary/priority/prefix");
    const enumPrefixes = new Set<string>();
    for (const [templateId, policy] of Object.entries(policies)) {
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            const value = mapping.labelPrefix;
            if (value != null && Object.keys(mapping.labels).length > 0 && !enumPrefixes.has(lower(value))) {
                enumPrefixes.add(lower(value));
                carriers.push([
                    value,
                    `/templates/policies/${escapePointer(templateId)}/enumFields/${escapePointer(field)}/labelPrefix`
                ]);
            }
        }
    }
    for (let i = 0; i < carriers.length; i++) {
        for (let j = i + 1; j < carriers.length; j++) {
            const [a, pathA] = carriers[i];
            const [b, pathB] = carriers[j];
            if (startsWithIgnoreCase(a, b) || startsWithIgnoreCase(b, a)) {
                error(pathB, "PREFIX_OVERLAP", `prefix '${b}' overlaps '${a}' (${pathA})`);
            }
        }
    }
    profile.labels.ignorePrefixes.forEach((ignored, index) => {
        const path = `/labels/ignorePrefixes/${index}`;
        if (ignored.length == 0) {
            error(path, "PREFIX_INVALID", "empty prefix");
            return;
        }
        for (const [value, carrierPath] of carriers) {
            if (startsWithIgnoreCase(value, ignored) || startsWithIgnoreCase(ignored, value)) {
                error(
                    path,
                    "PREFIX_OVERLAP",
                    `ignored prefix '${ignored}' overlaps the carrier prefix '${value}' (${carrierPath})`
                );
            }
        }
    });

    // without a catalog: at least the label names the profile spells out itself
    if (!knownCatalog) {
        for (const entry of profileOnlyLabels(profile, vocabulary)) {
            if (entry.kind != "enumValue") {
                const problem = labelProblem(entry.label);
                if (problem != null) {
                    error(entry.path, problem[0], problem[1]);
                }
            }
        }
    }
    return { errors, warnings };
}

function forbiddenChars(capabilities: MappingCapabilities | null | undefined): string[] {
    const value = capabilities?.labelForbiddenChars;
    if (value == undefined) {
        return [];
    }
    return Array.isArray(value) ? value.flatMap((entry) => [...String(entry)]) : [...value];
}

// ------------------------------------------------------------------ presets

export type MappingPresetId = "plain" | "cohort-monorepo" | "component-repo" | "mixed-component-repo";

export interface MappingPreset {
    id: MappingPresetId;
    title: string;
    description: string;
    /**
     * Policy keys the preset proposes for `sync-policy` (cohort monorepo: dry run first, edit student issues,
     * correction notes); the UI asks before applying them, and saving them may need ADMIN on the IMS (widening)
     */
    proposedPolicy?: Record<string, unknown>;
    /** What else to set up (scope, other IMS projects) */
    notes?: string;
}

/** Trackers with a workflow of their own (Jira) keep state, type and priority in fields, which presets do not guess */
const nativeFieldsNote =
    "Trackers with their own status, type and priority fields (e.g. Jira): after applying, set the carriers " +
    'to "Native status", "Native issue type" and "Native priority", then pair the equal names.';

export const mappingPresets: readonly MappingPreset[] = [
    {
        id: "plain",
        title: "Plain",
        description:
            "Title, description, open/closed, labels, assignees and comments as without a mapping, but validated. " +
            "Use it to switch a cohort mapping off without deleting the field."
    },
    {
        id: "cohort-monorepo",
        title: "Cohort monorepo",
        description:
            "One repository for a project and its components (iPraktikum): component/… labels route issues to the " +
            "components in scope, workflow/…, type/… and priority/… labels carry state, type and priority, the " +
            "description section carries the exact values, relations become native links where the IMS has them, " +
            "and one assignment per issue becomes the native assignee.",
        proposedPolicy: { mode: "DRY_RUN", editForeignIssues: "ALL", foreignCommentEdits: "CORRECTION_NOTE" },
        notes:
            "Add the project's components to the sync scope. Start with a dry run, check the preview, then switch the " +
            "policy to live. " +
            nativeFieldsNote
    },
    {
        id: "component-repo",
        title: "Component repository (several repositories per project)",
        description:
            "One repository per component: no routing; state, type and priority as labels, the description section, " +
            "relations as native links where the IMS has them. Use the same preset (or copy the mapping) on the other " +
            "repositories so they share the vocabulary.",
        proposedPolicy: { mode: "DRY_RUN" },
        notes: nativeFieldsNote
    },
    {
        id: "mixed-component-repo",
        title: "Component repository next to a monorepo (mixed)",
        description:
            "A component that also has its own repository while a cohort monorepo covers it: same label vocabulary as " +
            "the monorepo, no routing, no section. Issues of the component reach both repositories.",
        notes:
            "Monorepo issues are relayed here once (originals only). Set this IMS project's export policy to " +
            '"Sensitive: local content only" if they must not reach this repository.'
    }
];

/** True if [capabilities] are unknown or include the link kind */
function supportsLink(capabilities: MappingCapabilities | null | undefined, kind: NativeLinkKind): boolean {
    return capabilities?.linkKinds == undefined || capabilities.linkKinds.includes(kind);
}

/**
 * A template policy with defaults from the catalog: first open state as initial / reopen state, first closed state as
 * closed state, first type as default type, one state label per state, native assignee [assigneeMode] for any role
 */
export function defaultTemplatePolicy(
    template: CatalogTemplate | undefined,
    assigneeMode: NativeAssigneeMode
): Record<string, any> {
    const policy: Record<string, any> = { autoStates: true, nativeAssignee: { role: null, mode: assigneeMode } };
    if (template != undefined) {
        const open = template.states.find((state) => state.open);
        const closed = template.states.find((state) => !state.open);
        if (template.types.length > 0) {
            policy.defaultType = template.types[0].id;
        }
        if (open != undefined) {
            policy.initialState = open.id;
            policy.reopenState = open.id;
        }
        if (closed != undefined) {
            policy.closedState = closed.id;
        }
    }
    return policy;
}

/** Templates a preset creates policies for: those in use, else the usable (not abstract, not deprecated) ones */
function presetTemplates(catalog: MappingCatalog | undefined): CatalogTemplate[] {
    const templates = catalog?.templates ?? [];
    const inUse = templates.filter((template) => template.inUse);
    if (inUse.length > 0) {
        return inUse;
    }
    return templates.filter((template) => !template.abstract && !template.deprecated);
}

/**
 * The stored value a preset produces (always valid against the JSON schema). With a catalog, template policies are
 * created for the templates in use (or all usable ones) with defaults from [defaultTemplatePolicy]; relations become
 * native links only where the capabilities (if known) allow them.
 */
export function buildPreset(id: MappingPresetId, context: MappingContext = {}): Record<string, any> {
    if (id == "plain") {
        return { version: MAPPING_VERSION };
    }
    const capabilities = context.capabilities;
    const vocabulary = {
        state: { carrier: "label", prefix: "workflow/" },
        type: { carrier: "label", prefix: "type/" },
        priority: { carrier: "label", prefix: "priority/" }
    };
    const assigneeMode: NativeAssigneeMode = id == "mixed-component-repo" ? "ALL" : "PRIMARY";
    const templates = presetTemplates(context.catalog);
    const policies: Record<string, any> = {};
    for (const template of templates) {
        policies[template.id] = defaultTemplatePolicy(template, assigneeMode);
    }
    const templatesMapping: Record<string, any> = {};
    if (templates.length > 0) {
        templatesMapping.default = templates[0].id;
        templatesMapping.policies = policies;
    }
    // without RELATES links (e.g. Gitea) relations stay in Gropius and the section; BY_TYPE rules need relation types
    const relations = supportsLink(capabilities, "RELATES")
        ? { mode: "ALL_AS_LINK", link: "RELATES", importUntyped: true }
        : { mode: "OFF" };
    const profile: Record<string, any> = { version: MAPPING_VERSION };
    if (id == "cohort-monorepo") {
        profile.routing = { keepOnPrimary: true, components: { carrier: "label", prefix: "component/", aliases: {} } };
    } else {
        profile.routing = { keepOnPrimary: true, components: { carrier: "none" } };
    }
    if (Object.keys(templatesMapping).length > 0) {
        profile.templates = templatesMapping;
    }
    profile.vocabulary = vocabulary;
    if (id == "mixed-component-repo") {
        profile.relations = { mode: "OFF" };
        profile.section = { mode: "OFF" };
    } else {
        profile.relations = relations;
        profile.section = { mode: "ON" };
    }
    profile.labels = { ordinary: true };
    return profile;
}
