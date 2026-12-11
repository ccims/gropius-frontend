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
 * - [validateMapping]: semantic checks against the Gropius vocabulary and the adapter capabilities, mirroring the
 *   engine's `MappingValidator` where the rules are known (iPraktikum's workflow rules, label limits, carriers);
 *   the engine's verdict is in the sync report (`report.mapping.errors`) and wins,
 * - the label preview ([mappingLabels]) shows which native labels the profile produces.
 *
 * The editor works on the stored JSON object ([withMappingValue] / [withoutMappingValue]) and reads it through
 * [effectiveMapping] (defaults filled in), so keys the user did not touch stay absent and unknown keys are not
 * silently dropped (they are reported as errors instead, like the sync does).
 */
import mappingJsonSchema from "./schema/sync-mapping.schema.json";
import { validateJsonSchema } from "./jsonSchema";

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
export const rewriteLegacyModes = ["LAZY", "EAGER"] as const;
export type RewriteLegacy = (typeof rewriteLegacyModes)[number];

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
    /** bucket -> IssueState id */
    bucketDefaults: Record<string, string>;
    requiredFields: Record<string, unknown>;
    enumFields: Record<string, EnumFieldMapping>;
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

export interface StateMapping extends CarrierMapping<StateCarrier> {
    labelStyle: LabelStyle;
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
    rewriteLegacy: RewriteLegacy;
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
 * Structural errors of the stored value, empty if it is valid or null (no mapping). Same verdict as
 * `MappingProfile.parse` in sync-core: with any of these the sync does not sync the IMSProject (MAPPING_INVALID).
 * Known difference: JSON cannot tell `1.0` from `1` after parsing, the sync rejects `"version": 1.0`.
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
        return [{ path: "/version", code: "VERSION", message: `version must be ${MAPPING_VERSION}` }];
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
        nativeAssignee: { role: str(assignee.role), mode: oneOf(nativeAssigneeModes, assignee.mode, "ALL") }
    };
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
                values: stringMap(state.values)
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
            mode: oneOf(sectionModes, section.mode, "OFF"),
            rewriteLegacy: oneOf(rewriteLegacyModes, section.rewriteLegacy, "LAZY")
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
}

/** Adapter capabilities as published in the report (`report.capabilities`); all optional */
export interface MappingCapabilities {
    maxAssignees?: number | null;
    labelNameMaxLength?: number | null;
    labelForbiddenChars?: string | string[] | null;
    exclusiveLabelScopes?: string | null;
    linkKinds?: string[] | null;
    crossProjectLinks?: boolean | null;
    nativeFields?: { name: string; type?: string; values?: unknown[] | null; writable?: boolean }[] | null;
    structuredCarrier?: string | null;
}

export interface MappingContext {
    catalog?: MappingCatalog;
    /** null / undefined = unknown (no report yet): capability checks are skipped */
    capabilities?: MappingCapabilities | null;
    /** Key table (`"<kind>:<nodeId>"` -> key), e.g. from the report's resolved vocabulary */
    keys?: Record<string, string>;
}

/** Default of `labelNameMaxLength` when the adapter does not report one (sync-core DEFAULT_LABEL_NAME_MAX_LENGTH) */
export const DEFAULT_LABEL_NAME_MAX_LENGTH = 50;

/**
 * The enum values of a templated field whose JTD is a root string enum (`{"enum": [...]}`, possibly nullable), else
 * null: only such fields can be projected (design §2.6).
 */
export function enumFieldValues(schema: unknown): string[] | null {
    if (!isObject(schema) || !Array.isArray(schema.enum)) {
        return null;
    }
    return schema.enum.every((value: unknown) => typeof value === "string") ? [...schema.enum] : null;
}

// ------------------------------------------------------------------ keys and label names

/**
 * The key the sync derives from a name on first sight (design §2.5): lower case, runs of other characters than
 * `a-z0-9` become `-`, at most 40 characters. On a collision the sync appends a hash, and keys never change on a
 * rename, so the real key comes from the key table (report); this is only the expectation for new entries.
 */
export function slugKey(name: string): string {
    const slug = name
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40)
        .replace(/-+$/, "");
    return slug.length > 0 ? slug : "x";
}

/**
 * Native label name of a projection label. SCOPED labels on a platform with `::` scopes (GitLab Premium) use the
 * prefix without its trailing `/` as scope (`workflow/` + `todo` -> `workflow::todo`); everywhere else, and for PLAIN,
 * the name is prefix + suffix (Gitea exclusive labels keep the name, the scope is the part before the last `/`).
 */
export function labelName(
    prefix: string | null,
    suffix: string,
    style: LabelStyle = "PLAIN",
    exclusiveLabelScopes?: string | null
): string {
    const p = prefix ?? "";
    if (style == "SCOPED" && exclusiveLabelScopes == "DOUBLE_COLON" && p.length > 0) {
        return `${p.replace(/[/:]+$/, "")}::${suffix}`;
    }
    return p + suffix;
}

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

function keyOf(context: MappingContext, kind: string, entry: CatalogEntry): { key: string; known: boolean } {
    const key = context.keys?.[`${kind}:${entry.id}`];
    return key != undefined ? { key, known: true } : { key: slugKey(entry.name), known: false };
}

function suffixOf(
    context: MappingContext,
    kind: string,
    entry: CatalogEntry,
    aliases: Record<string, string>
): { suffix: string; source: MappingLabel["suffixSource"] } {
    const alias = aliases[entry.id];
    if (alias != undefined && alias.length > 0) {
        return { suffix: alias, source: "alias" };
    }
    const { key, known } = keyOf(context, kind, entry);
    return { suffix: key, source: known ? "key" : "expected-key" };
}

function escapePointer(segment: string): string {
    return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

/** The bucket (label suffix) of a state under a template policy, null if the state has none (an error) */
export function stateBucket(policy: TemplatePolicy, state: CatalogEntry, context: MappingContext): string | null {
    const bucket = policy.stateBuckets[state.id];
    if (bucket != undefined) {
        return bucket;
    }
    return policy.autoStates ? keyOf(context, "state", state).key : null;
}

/**
 * The projection labels of [profile]: routing labels of the scope trackables, state labels (buckets) per template,
 * type and priority labels, enum field labels. Only label carriers; entries the catalog does not know are listed by
 * the ids the profile names (aliases, buckets, enum labels).
 */
export function mappingLabels(profile: MappingProfile, context: MappingContext = {}): MappingLabel[] {
    const labels: MappingLabel[] = [];
    const catalog = context.catalog;
    const scopes = context.capabilities?.exclusiveLabelScopes;

    const routing = profile.routing.components;
    if (routing.carrier == "label") {
        const trackables = (catalog?.trackables ?? []).filter((trackable) => !trackable.primary);
        const known = new Set(trackables.map((trackable) => trackable.id));
        for (const trackable of trackables) {
            const { suffix, source } = suffixOf(context, "trackable", trackable, routing.aliases);
            labels.push({
                kind: "trackable",
                nodeId: trackable.id,
                templateId: null,
                title: trackable.name,
                suffix,
                suffixSource: source,
                label: labelName(routing.prefix, suffix),
                path: `/routing/components/aliases/${escapePointer(trackable.id)}`
            });
        }
        for (const [id, alias] of Object.entries(routing.aliases)) {
            if (!known.has(id)) {
                labels.push({
                    kind: "trackable",
                    nodeId: id,
                    templateId: null,
                    title: id,
                    suffix: alias,
                    suffixSource: "alias",
                    label: labelName(routing.prefix, alias),
                    path: `/routing/components/aliases/${escapePointer(id)}`
                });
            }
        }
    }

    const state = profile.vocabulary.state;
    if (state.carrier == "label") {
        for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
            const template = catalog?.templates.find((entry) => entry.id == templateId);
            const seen = new Set<string>();
            for (const entry of template?.states ?? []) {
                const bucket = stateBucket(policy, entry, context);
                if (bucket == null || seen.has(bucket)) {
                    continue;
                }
                seen.add(bucket);
                const explicit = policy.stateBuckets[entry.id] != undefined;
                labels.push({
                    kind: explicit ? "bucket" : "state",
                    nodeId: explicit ? null : entry.id,
                    templateId,
                    title: explicit ? `bucket ${bucket}` : entry.name,
                    suffix: bucket,
                    suffixSource: explicit
                        ? "bucket"
                        : context.keys?.[`state:${entry.id}`] != undefined
                          ? "key"
                          : "expected-key",
                    label: labelName(state.prefix, bucket, state.labelStyle, scopes),
                    path: explicit
                        ? `/templates/policies/${escapePointer(templateId)}/stateBuckets/${escapePointer(entry.id)}`
                        : `/templates/policies/${escapePointer(templateId)}/autoStates`
                });
            }
            if (template == undefined) {
                for (const bucket of new Set(Object.values(policy.stateBuckets))) {
                    labels.push({
                        kind: "bucket",
                        nodeId: null,
                        templateId,
                        title: `bucket ${bucket}`,
                        suffix: bucket,
                        suffixSource: "bucket",
                        label: labelName(state.prefix, bucket, state.labelStyle, scopes),
                        path: `/templates/policies/${escapePointer(templateId)}/stateBuckets`
                    });
                }
            }
        }
    }

    for (const kind of ["type", "priority"] as const) {
        const mapping = profile.vocabulary[kind];
        if (mapping.carrier != "label") {
            continue;
        }
        const entries = new Map<string, CatalogEntry>();
        for (const template of catalog?.templates ?? []) {
            if (!(template.id in profile.templates.policies)) {
                continue;
            }
            for (const entry of kind == "type" ? template.types : template.priorities) {
                entries.set(entry.id, entry);
            }
        }
        for (const entry of entries.values()) {
            const { suffix, source } = suffixOf(context, kind, entry, mapping.aliases);
            labels.push({
                kind,
                nodeId: entry.id,
                templateId: null,
                title: entry.name,
                suffix,
                suffixSource: source,
                label: labelName(mapping.prefix, suffix),
                path: `/vocabulary/${kind}/aliases/${escapePointer(entry.id)}`
            });
        }
        for (const [id, alias] of Object.entries(mapping.aliases)) {
            if (!entries.has(id)) {
                labels.push({
                    kind,
                    nodeId: id,
                    templateId: null,
                    title: id,
                    suffix: alias,
                    suffixSource: "alias",
                    label: labelName(mapping.prefix, alias),
                    path: `/vocabulary/${kind}/aliases/${escapePointer(id)}`
                });
            }
        }
    }

    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            for (const [value, label] of Object.entries(mapping.labels)) {
                labels.push({
                    kind: "enumValue",
                    nodeId: null,
                    templateId,
                    title: `${field} = ${value}`,
                    suffix: label.startsWith(mapping.labelPrefix ?? "")
                        ? label.slice((mapping.labelPrefix ?? "").length)
                        : label,
                    suffixSource: "explicit",
                    label,
                    path: `/templates/policies/${escapePointer(templateId)}/enumFields/${escapePointer(field)}/labels/${escapePointer(value)}`
                });
            }
        }
    }
    return labels;
}

// ------------------------------------------------------------------ semantic checks

export interface MappingValidation {
    errors: MappingIssue[];
    warnings: MappingIssue[];
}

function forbiddenChars(capabilities: MappingCapabilities | null | undefined): string[] {
    const value = capabilities?.labelForbiddenChars;
    if (value == undefined) {
        return [];
    }
    return Array.isArray(value) ? value.flatMap((entry) => [...String(entry)]) : [...value];
}

/** Carrier prefixes of a profile with their paths, for the overlap check */
function carrierPrefixes(profile: MappingProfile): { prefix: string; path: string; templateId: string | null }[] {
    const prefixes: { prefix: string; path: string; templateId: string | null }[] = [];
    const add = (prefix: string | null, path: string, templateId: string | null = null) => {
        if (prefix != null && prefix.length > 0) {
            prefixes.push({ prefix, path, templateId });
        }
    };
    if (profile.routing.components.carrier == "label") {
        add(profile.routing.components.prefix, "/routing/components/prefix");
    }
    for (const kind of ["state", "type", "priority"] as const) {
        if (profile.vocabulary[kind].carrier == "label") {
            add(profile.vocabulary[kind].prefix, `/vocabulary/${kind}/prefix`);
        }
    }
    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            add(
                mapping.labelPrefix,
                `/templates/policies/${escapePointer(templateId)}/enumFields/${escapePointer(field)}/labelPrefix`,
                templateId
            );
        }
    }
    return prefixes;
}

/**
 * Semantic checks of a structurally valid profile against the Gropius vocabulary ([MappingContext.catalog]), the key
 * table and the adapter capabilities; each part is only checked when it is known. Mirrors the engine's validation
 * where its rules are fixed by the design (§2.3–§2.10, iPraktikum's workflow rules); the engine's verdict in the
 * report wins. Errors block the project (MAPPING_INVALID) in the engine; warnings are degradations.
 */
export function validateMapping(profile: MappingProfile, context: MappingContext = {}): MappingValidation {
    const errors: MappingIssue[] = [];
    const warnings: MappingIssue[] = [];
    const error = (path: string, code: string, message: string) => errors.push({ path, code, message });
    const warn = (path: string, code: string, message: string) => warnings.push({ path, code, message });
    const catalog = context.catalog;
    const capabilities = context.capabilities;
    const templates = new Map((catalog?.templates ?? []).map((template) => [template.id, template]));
    const nativeFields = new Map((capabilities?.nativeFields ?? []).map((field) => [field.name, field]));

    // carriers that need a prefix / a native field
    const routing = profile.routing.components;
    if (routing.carrier == "label" && !routing.prefix) {
        error("/routing/components/prefix", "PREFIX_MISSING", "Label routing needs a prefix, e.g. component/");
    }
    if (routing.carrier == "native-component") {
        warn("/routing/components/carrier", "NOT_SUPPORTED", "Native components are not supported by any adapter yet");
    }
    if (routing.carrier != "none" && catalog != undefined && catalog.trackables.every((entry) => entry.primary)) {
        warn(
            "/routing/components/carrier",
            "NO_SCOPE",
            "Routing has nothing to route to: the IMS project has no scope trackables"
        );
    }
    for (const kind of ["state", "type", "priority"] as const) {
        const mapping = profile.vocabulary[kind];
        if (mapping.carrier == "label" && !mapping.prefix) {
            error(`/vocabulary/${kind}/prefix`, "PREFIX_MISSING", `A ${kind} label carrier needs a prefix`);
        }
        if (mapping.carrier.startsWith("native-")) {
            if (!mapping.field) {
                error(`/vocabulary/${kind}/field`, "FIELD_MISSING", `The native ${kind} carrier needs a native field`);
            } else if (capabilities != undefined && !nativeFields.has(mapping.field)) {
                error(
                    `/vocabulary/${kind}/field`,
                    "CAPABILITY_MISSING",
                    `The IMS has no native field "${mapping.field}"`
                );
            }
        }
    }
    if (
        profile.vocabulary.state.labelStyle == "SCOPED" &&
        profile.vocabulary.state.carrier == "label" &&
        capabilities != undefined &&
        (capabilities.exclusiveLabelScopes ?? "NONE") == "NONE"
    ) {
        warn(
            "/vocabulary/state/labelStyle",
            "CAPABILITY_MISSING",
            "This IMS has no exclusive (scoped) labels; the sync uses PLAIN labels"
        );
    }

    // prefixes must not overlap (a label must belong to exactly one carrier); enum prefixes only within a template
    const prefixes = carrierPrefixes(profile);
    for (let i = 0; i < prefixes.length; i++) {
        for (let j = i + 1; j < prefixes.length; j++) {
            const a = prefixes[i];
            const b = prefixes[j];
            if (a.templateId != null && b.templateId != null && a.templateId != b.templateId) {
                continue;
            }
            if (a.prefix.startsWith(b.prefix) || b.prefix.startsWith(a.prefix)) {
                error(b.path, "PREFIX_OVERLAP", `Prefix "${b.prefix}" overlaps "${a.prefix}" (${a.path})`);
            }
        }
    }
    for (const [index, ignored] of profile.labels.ignorePrefixes.entries()) {
        const overlap = prefixes.find((entry) => entry.prefix.startsWith(ignored) || ignored.startsWith(entry.prefix));
        if (overlap != undefined) {
            warn(
                `/labels/ignorePrefixes/${index}`,
                "PREFIX_OVERLAP",
                `Ignored prefix "${ignored}" overlaps the carrier prefix "${overlap.prefix}"`
            );
        }
    }

    // aliases: unique per kind, not another entry's key, valid suffixes
    const aliasSets: [string, string, Record<string, string>][] = [
        ["trackable", "/routing/components/aliases", routing.aliases],
        ["type", "/vocabulary/type/aliases", profile.vocabulary.type.aliases],
        ["priority", "/vocabulary/priority/aliases", profile.vocabulary.priority.aliases]
    ];
    for (const [kind, path, aliases] of aliasSets) {
        const seen = new Map<string, string>();
        for (const [id, alias] of Object.entries(aliases)) {
            const aliasPath = `${path}/${escapePointer(id)}`;
            if (alias.trim().length == 0 || /\s/.test(alias)) {
                error(aliasPath, "ALIAS_INVALID", `Alias "${alias}" must not be empty or contain whitespace`);
            }
            const other = seen.get(alias);
            if (other != undefined) {
                error(aliasPath, "ALIAS_DUPLICATE", `Alias "${alias}" is also used for ${other}`);
            }
            seen.set(alias, id);
            for (const [key, value] of Object.entries(context.keys ?? {})) {
                if (
                    key.startsWith(`${kind}:`) &&
                    key != `${kind}:${id}` &&
                    value == alias &&
                    !(key.slice(kind.length + 1) in aliases)
                ) {
                    error(
                        aliasPath,
                        "ALIAS_COLLISION",
                        `Alias "${alias}" equals the key of ${key.slice(kind.length + 1)}`
                    );
                }
            }
        }
    }
    if (catalog != undefined && catalog.trackables.length > 0) {
        const scope = new Set(catalog.trackables.filter((entry) => !entry.primary).map((entry) => entry.id));
        for (const id of Object.keys(routing.aliases)) {
            if (!scope.has(id)) {
                warn(
                    `/routing/components/aliases/${escapePointer(id)}`,
                    "UNKNOWN_ID",
                    `${id} is not a scope trackable of this IMS project`
                );
            }
        }
    }

    // templates
    const knownTemplates = catalog != undefined && catalog.templates.length > 0;
    if (profile.templates.default != null) {
        if (knownTemplates && !templates.has(profile.templates.default)) {
            error("/templates/default", "UNKNOWN_ID", "The default template is not a known issue template");
        } else if (!(profile.templates.default in profile.templates.policies) && mapsVocabulary(profile)) {
            warn(
                "/templates/default",
                "TEMPLATE_UNMAPPED",
                "The default template has no policy: incoming issues with it are held"
            );
        }
    }
    const nativeFieldUse = new Map<string, string>();
    for (const [templateId, policy] of Object.entries(profile.templates.policies)) {
        const base = `/templates/policies/${escapePointer(templateId)}`;
        const template = templates.get(templateId);
        if (template == undefined) {
            if (knownTemplates) {
                error(base, "UNKNOWN_ID", `${templateId} is not a known issue template`);
            }
        } else {
            if (template.abstract) {
                warn(base, "TEMPLATE_ABSTRACT", `${template.name} is abstract: issues never have it`);
            }
            validateTemplatePolicy(profile, policy, template, base, context, error, warn);
        }
        for (const [field, mapping] of Object.entries(policy.enumFields)) {
            const fieldPath = `${base}/enumFields/${escapePointer(field)}`;
            const values = template != undefined ? enumFieldValues(template.fieldSpecs[field]) : null;
            if (template != undefined && !(field in template.fieldSpecs)) {
                error(fieldPath, "UNKNOWN_FIELD", `${template.name} has no field "${field}"`);
            } else if (template != undefined && values == null) {
                error(fieldPath, "FIELD_NOT_ENUM", `"${field}" is not a string enum field`);
            }
            if (values != null) {
                const missing = values.filter((value) => !(value in mapping.labels));
                if (missing.length > 0 && Object.keys(mapping.labels).length > 0) {
                    error(`${fieldPath}/labels`, "ENUM_NOT_COVERED", `No label for ${missing.join(", ")}`);
                }
                const extra = Object.keys(mapping.labels).filter((value) => !values.includes(value));
                if (extra.length > 0) {
                    error(`${fieldPath}/labels`, "UNKNOWN_VALUE", `"${field}" has no value ${extra.join(", ")}`);
                }
            }
            const labelOwners = new Map<string, string>();
            for (const [value, label] of Object.entries(mapping.labels)) {
                if (mapping.labelPrefix && !label.startsWith(mapping.labelPrefix)) {
                    error(
                        `${fieldPath}/labels/${escapePointer(value)}`,
                        "LABEL_PREFIX",
                        `Label "${label}" does not start with the field's prefix "${mapping.labelPrefix}"`
                    );
                }
                if (labelOwners.has(label)) {
                    error(
                        `${fieldPath}/labels/${escapePointer(value)}`,
                        "LABEL_DUPLICATE",
                        `Label "${label}" is also used for ${labelOwners.get(label)}`
                    );
                }
                labelOwners.set(label, value);
            }
            if (Object.keys(mapping.labels).length > 0 && !mapping.labelPrefix) {
                error(`${fieldPath}/labelPrefix`, "PREFIX_MISSING", "Enum field labels need a reserved prefix");
            }
            if (mapping.native != null) {
                validateNativeField(mapping.native, values, `${fieldPath}/native`, nativeFields, capabilities, error);
                // at most one templated field per native field (the same field name in several templates is fine)
                const user = nativeFieldUse.get(mapping.native.field);
                if (user != undefined && user != field) {
                    error(
                        `${fieldPath}/native/field`,
                        "NATIVE_FIELD_SHARED",
                        `Native field "${mapping.native.field}" is already used for the field "${user}"`
                    );
                } else {
                    nativeFieldUse.set(mapping.native.field, field);
                }
            }
        }
    }

    // relations
    const relations = profile.relations;
    const linkKinds = capabilities?.linkKinds;
    if (relations.mode == "ALL_AS_LINK") {
        if (relations.link == "OTHER") {
            error("/relations/link", "LINK_KIND_INVALID", "OTHER links are only read, never written");
        } else if (linkKinds != undefined && !linkKinds.includes(relations.link)) {
            warn(
                "/relations/link",
                "CAPABILITY_MISSING",
                `This IMS has no ${relations.link} links: relations stay in Gropius and the section`
            );
        }
    }
    if (relations.mode == "BY_TYPE") {
        const relationTypes = new Set(
            (catalog?.templates ?? []).flatMap((template) => template.relationTypes.map((entry) => entry.id))
        );
        const seen = new Set<string>();
        relations.byType.forEach((rule, index) => {
            const path = `/relations/byType/${index}`;
            if (seen.has(rule.type)) {
                error(`${path}/type`, "RULE_DUPLICATE", "Only one rule per relation type");
            }
            seen.add(rule.type);
            if (relationTypes.size > 0 && !relationTypes.has(rule.type)) {
                error(`${path}/type`, "UNKNOWN_ID", `${rule.type} is not a known relation type`);
            }
            if (rule.native == "OTHER") {
                error(`${path}/native`, "LINK_KIND_INVALID", "OTHER links are only read, never written");
            } else if (linkKinds != undefined && !linkKinds.includes(rule.native)) {
                warn(
                    `${path}/native`,
                    "CAPABILITY_MISSING",
                    `This IMS has no ${rule.native} links: these relations stay in Gropius and the section`
                );
            }
        });
        if (relations.byType.length == 0) {
            warn("/relations/byType", "NO_RULES", "BY_TYPE without rules projects no relations");
        }
    }

    if (
        profile.section.mode == "ON" &&
        capabilities?.structuredCarrier != undefined &&
        capabilities.structuredCarrier == "NONE"
    ) {
        warn("/section/mode", "CAPABILITY_MISSING", "This IMS cannot carry the sync section");
    }

    // label names against the adapter's limits
    const maxLength = capabilities?.labelNameMaxLength ?? DEFAULT_LABEL_NAME_MAX_LENGTH;
    const forbidden = forbiddenChars(capabilities);
    const owners = new Map<string, MappingLabel>();
    for (const label of mappingLabels(profile, context)) {
        if (label.label.length > maxLength) {
            error(label.path, "LABEL_TOO_LONG", `Label "${label.label}" is longer than ${maxLength} characters`);
        }
        const bad = forbidden.filter((char) => label.label.includes(char));
        if (bad.length > 0) {
            error(label.path, "LABEL_FORBIDDEN_CHAR", `Label "${label.label}" contains ${bad.join(" ")}`);
        }
        const owner = owners.get(label.label);
        if (
            owner != undefined &&
            owner.kind != label.kind &&
            !(owner.kind == "state" && label.kind == "bucket") &&
            !(owner.kind == "bucket" && label.kind == "state")
        ) {
            error(label.path, "LABEL_DUPLICATE", `Label "${label.label}" is also produced for ${owner.title}`);
        }
        owners.set(label.label, label);
    }
    return { errors, warnings };
}

/** True if the profile projects any vocabulary (then issues of templates without policy are held) */
export function mapsVocabulary(profile: MappingProfile): boolean {
    const v = profile.vocabulary;
    return (
        v.state.carrier != "none" ||
        v.type.carrier != "none" ||
        v.priority.carrier != "none" ||
        profile.section.mode == "ON"
    );
}

function validateNativeField(
    native: NativeFieldMapping,
    values: string[] | null,
    path: string,
    nativeFields: Map<string, NonNullable<MappingCapabilities["nativeFields"]>[number]>,
    capabilities: MappingCapabilities | null | undefined,
    error: (path: string, code: string, message: string) => void
) {
    if (!native.field) {
        error(`${path}/field`, "FIELD_MISSING", "Choose the native field");
        return;
    }
    const descriptor = nativeFields.get(native.field);
    if (capabilities != undefined && descriptor == undefined) {
        error(`${path}/field`, "CAPABILITY_MISSING", `The IMS has no native field "${native.field}"`);
    } else if (descriptor != undefined && descriptor.writable === false) {
        error(`${path}/field`, "CAPABILITY_MISSING", `The native field "${native.field}" is read-only`);
    }
    if (values != null) {
        const missing = values.filter((value) => !(value in native.values));
        if (missing.length > 0) {
            error(`${path}/values`, "ENUM_NOT_COVERED", `No native value for ${missing.join(", ")}`);
        }
    }
    const nativeValues = Object.values(native.values);
    if (new Set(nativeValues.map((value) => JSON.stringify(value))).size != nativeValues.length) {
        error(`${path}/values`, "VALUE_DUPLICATE", "Native values must be distinct");
    }
    if (descriptor?.type == "int" || native.field == "weight") {
        if (nativeValues.some((value) => typeof value !== "number" || !Number.isInteger(value) || value < 0)) {
            error(`${path}/values`, "VALUE_INVALID", `"${native.field}" takes whole numbers of at least 0`);
        }
    } else if (Array.isArray(descriptor?.values)) {
        const allowed = descriptor!.values!.map((value) => String(value));
        const unknown = nativeValues.filter((value) => !allowed.includes(String(value)));
        if (unknown.length > 0) {
            error(`${path}/values`, "VALUE_INVALID", `"${native.field}" has no value ${unknown.join(", ")}`);
        }
    }
}

function validateTemplatePolicy(
    profile: MappingProfile,
    policy: TemplatePolicy,
    template: CatalogTemplate,
    base: string,
    context: MappingContext,
    error: (path: string, code: string, message: string) => void,
    warn: (path: string, code: string, message: string) => void
) {
    const states = new Map(template.states.map((state) => [state.id, state]));
    if (policy.defaultType != null && !template.types.some((type) => type.id == policy.defaultType)) {
        error(`${base}/defaultType`, "UNKNOWN_ID", `The default type is not a type of ${template.name}`);
    }
    const defaults: [keyof TemplatePolicy, boolean, string][] = [
        ["initialState", true, "The initial state must be an open state"],
        ["closedState", false, "The closed state must be a closed state"],
        ["reopenState", true, "The reopen state must be an open state"]
    ];
    for (const [key, open, message] of defaults) {
        const id = policy[key] as string | null;
        if (id == null) {
            continue;
        }
        const state = states.get(id);
        if (state == undefined) {
            error(`${base}/${key}`, "UNKNOWN_ID", `Not a state of ${template.name}`);
        } else if (state.open != open) {
            error(`${base}/${key}`, "STATE_OPEN_MISMATCH", message);
        }
    }
    for (const id of Object.keys(policy.stateBuckets)) {
        if (!states.has(id)) {
            error(`${base}/stateBuckets/${escapePointer(id)}`, "UNKNOWN_ID", `Not a state of ${template.name}`);
        }
    }
    if (profile.vocabulary.state.carrier == "label") {
        // iPraktikum Workflow.validate: every state has a bucket, a bucket never mixes open and closed states, and
        // every bucket has a default state in it (implicit for an automatic single-state bucket)
        const buckets = new Map<string, CatalogState[]>();
        for (const state of template.states) {
            const bucket = stateBucket(policy, state, context);
            if (bucket == null) {
                error(
                    `${base}/stateBuckets`,
                    "STATE_UNMAPPED",
                    `State ${state.name} needs a bucket (or turn on automatic state labels)`
                );
                continue;
            }
            buckets.set(bucket, [...(buckets.get(bucket) ?? []), state]);
        }
        const explicitBuckets = new Set(Object.values(policy.stateBuckets));
        for (const [bucket, entries] of buckets) {
            if (new Set(entries.map((entry) => entry.open)).size > 1) {
                error(
                    `${base}/stateBuckets`,
                    "BUCKET_MIXED",
                    `Bucket "${bucket}" mixes open and closed states (${entries.map((entry) => entry.name).join(", ")})`
                );
            }
            const defaultState = policy.bucketDefaults[bucket];
            if (defaultState == undefined) {
                if (!(policy.autoStates && !explicitBuckets.has(bucket))) {
                    if (entries.length > 1 || explicitBuckets.has(bucket)) {
                        error(
                            `${base}/bucketDefaults`,
                            "BUCKET_DEFAULT_MISSING",
                            `Choose a default state for bucket "${bucket}"`
                        );
                    }
                }
            } else if (!entries.some((entry) => entry.id == defaultState)) {
                error(
                    `${base}/bucketDefaults/${escapePointer(bucket)}`,
                    "BUCKET_DEFAULT_OUTSIDE",
                    `The default state of bucket "${bucket}" is not in that bucket`
                );
            }
        }
        for (const bucket of Object.keys(policy.bucketDefaults)) {
            if (!buckets.has(bucket)) {
                warn(
                    `${base}/bucketDefaults/${escapePointer(bucket)}`,
                    "UNUSED",
                    `There is no bucket "${bucket}" in this template`
                );
            }
        }
    }
    const role = policy.nativeAssignee.role;
    if (role != null && !template.assignmentTypes.some((entry) => entry.id == role)) {
        error(`${base}/nativeAssignee/role`, "UNKNOWN_ID", `Not an assignment type of ${template.name}`);
    }
    const maxAssignees = context.capabilities?.maxAssignees;
    if (policy.nativeAssignee.mode == "ALL" && maxAssignees == 1) {
        warn(
            `${base}/nativeAssignee/mode`,
            "CAPABILITY_LIMITED",
            "This IMS has a single assignee: with several eligible assignments the sync projects one (PRIMARY)"
        );
    }
    for (const field of Object.keys(policy.requiredFields)) {
        if (!(field in template.fieldSpecs)) {
            error(
                `${base}/requiredFields/${escapePointer(field)}`,
                "UNKNOWN_FIELD",
                `${template.name} has no field "${field}"`
            );
        }
    }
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
            "policy to live."
    },
    {
        id: "component-repo",
        title: "Component repository (several repositories per project)",
        description:
            "One repository per component: no routing; state, type and priority as labels, the description section, " +
            "relations as native links where the IMS has them. Use the same preset (or copy the mapping) on the other " +
            "repositories so they share the vocabulary.",
        proposedPolicy: { mode: "DRY_RUN" }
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
        profile.section = { mode: "ON", rewriteLegacy: "LAZY" };
    }
    profile.labels = { ordinary: true };
    return profile;
}
