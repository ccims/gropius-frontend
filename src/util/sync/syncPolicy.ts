/**
 * The sync policy of an IMSProject, stored as a JSON object in its templated field `sync-policy`.
 * Mirrors `SyncPolicy` in gropius-sync `sync-core/.../policy/SyncPolicy.kt`: missing keys take their defaults,
 * unknown keys are ignored by the sync (and kept by the editor). A known key with an invalid value makes the whole
 * policy invalid: the sync fails closed and does not sync the IMSProject at all (`CONFIG_INVALID`), see
 * [syncPolicyErrors].
 */

/** Name of the templated field of an IMSProject that holds the policy */
export const SYNC_POLICY_FIELD = "sync-policy";

export const syncDirections = ["BOTH", "IMPORT_ONLY", "EXPORT_ONLY"] as const;
export type SyncDirection = (typeof syncDirections)[number];

export const exportPolicies = ["ORIGINALS_ONLY", "LOCAL_ONLY", "ALL"] as const;
export type ExportPolicy = (typeof exportPolicies)[number];

export const originModes = ["PLAIN", "HASHED"] as const;
export type OriginMode = (typeof originModes)[number];

export const untrustedCommentsModes = ["HOLD", "IMPORT"] as const;
export type UntrustedCommentsMode = (typeof untrustedCommentsModes)[number];

/** Operating mode (cohort sync): LIVE syncs, DRY_RUN only writes the report, PAUSED does nothing */
export const syncModes = ["LIVE", "DRY_RUN", "PAUSED"] as const;
export type SyncMode = (typeof syncModes)[number];

/**
 * How far the sync may edit native issues it did not create (cohort sync). Stored as `false` (NONE), `true` (FIELDS)
 * or `"ALL"` under the key `editForeignIssues`; the sync also reads `"FIELDS"`. Ordered NONE < FIELDS < ALL.
 */
export const foreignIssueEditLevels = ["NONE", "FIELDS", "ALL"] as const;
export type ForeignIssueEdits = (typeof foreignIssueEditLevels)[number];

/** What a Gropius edit of a comment whose native counterpart the sync does not own does (cohort sync) */
export const foreignCommentEditsModes = ["IGNORE", "CORRECTION_NOTE"] as const;
export type ForeignCommentEdits = (typeof foreignCommentEditsModes)[number];

/** Images of the IMS project: taken over into Gropius, or their addresses stay as they are */
export const importAttachmentsModes = ["IMAGES", "OFF"] as const;
export type ImportAttachments = (typeof importAttachmentsModes)[number];

/** Images of Gropius: uploaded to the IMS project where possible, or copies only link to them */
export const exportAttachmentsModes = ["UPLOAD", "LINK"] as const;
export type ExportAttachments = (typeof exportAttachmentsModes)[number];

export interface SyncPolicy {
    direction: SyncDirection;
    exportPolicy: ExportPolicy;
    forwardImported: boolean;
    identityPreserving: boolean;
    originMode: OriginMode;
    trustedSyncAccounts: string[];
    /** Effective level; see [ForeignIssueEdits] for the stored form */
    editForeignIssues: ForeignIssueEdits;
    hopLimit: number;
    maxCopies: number;
    maxCreatesPerCycle: number;
    holdCycles: number;
    echoWindowCycles: number;
    echoMatching: boolean;
    resolveRaces: boolean;
    untrustedComments: UntrustedCommentsMode;
    mode: SyncMode;
    maxWritesPerCycle: number;
    foreignCommentEdits: ForeignCommentEdits;
    importAttachments: ImportAttachments;
    exportAttachments: ExportAttachments;
}

export type SyncPolicyKey = keyof SyncPolicy;

/**
 * The value of the templated field: null (all defaults) or an object with some of the keys.
 * The sync also accepts a string holding such an object; any other value is invalid ([syncPolicyErrors]).
 */
export type StoredSyncPolicy = Record<string, unknown> | string | null | undefined;

export const defaultSyncPolicy: Readonly<SyncPolicy> = Object.freeze({
    direction: "BOTH",
    exportPolicy: "ORIGINALS_ONLY",
    forwardImported: true,
    identityPreserving: true,
    originMode: "PLAIN",
    trustedSyncAccounts: [],
    editForeignIssues: "NONE",
    hopLimit: 6,
    maxCopies: 2,
    maxCreatesPerCycle: 50,
    holdCycles: 2,
    echoWindowCycles: 5,
    echoMatching: true,
    resolveRaces: true,
    untrustedComments: "HOLD",
    mode: "LIVE",
    maxWritesPerCycle: 200,
    foreignCommentEdits: "IGNORE",
    importAttachments: "IMAGES",
    exportAttachments: "UPLOAD"
});

export const syncPolicyKeys = Object.keys(defaultSyncPolicy) as SyncPolicyKey[];

/**
 * Keys added with cohort sync. The `sync-policy` JTD of a template from before cohort sync rejects them on save
 * (and `editForeignIssues: "ALL"`), see [isCohortPolicySchema].
 */
export const cohortPolicyKeys: readonly SyncPolicyKey[] = ["mode", "maxWritesPerCycle", "foreignCommentEdits"];

/** Keys added with images. A template from before rejects them on save, see [isAttachmentPolicySchema] */
export const attachmentPolicyKeys: readonly SyncPolicyKey[] = ["importAttachments", "exportAttachments"];

const enumKeys: Partial<Record<SyncPolicyKey, readonly string[]>> = {
    direction: syncDirections,
    exportPolicy: exportPolicies,
    originMode: originModes,
    untrustedComments: untrustedCommentsModes,
    mode: syncModes,
    foreignCommentEdits: foreignCommentEditsModes,
    importAttachments: importAttachmentsModes,
    exportAttachments: exportAttachmentsModes
};

/** Integer keys that must not be negative (the other integer keys accept any int32) */
const nonNegativeIntKeys: readonly SyncPolicyKey[] = ["maxWritesPerCycle"];

/** Stored values of `editForeignIssues` besides booleans (case-insensitive) */
const FOREIGN_ISSUE_EDIT_STRINGS = ["FIELDS", "ALL"];

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

/**
 * The stored value as an object of keys, like `SyncPolicy.parse` reads it: null / undefined = all defaults
 * (`null`), an object, or a string holding a JSON object. Anything else is invalid (`undefined`).
 */
function storedPolicyObject(stored: unknown): Record<string, unknown> | null | undefined {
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
    if (value == undefined || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
    }
    return value as Record<string, unknown>;
}

/** Why the stored value of one key is invalid, null if it is valid (or null / absent = default) */
function policyValueError(key: SyncPolicyKey, value: unknown): string | null {
    if (value === undefined || value === null) {
        return null;
    }
    if (key === "editForeignIssues") {
        return parseForeignIssueEdits(value) != undefined ? null : "must be true, false, FIELDS or ALL";
    }
    const allowed = enumKeys[key];
    const defaultValue = defaultSyncPolicy[key];
    if (allowed != undefined) {
        const upper = typeof value === "string" ? value.toUpperCase() : undefined;
        return upper != undefined && allowed.includes(upper) ? null : `must be one of ${allowed.join(", ")}`;
    }
    if (Array.isArray(defaultValue)) {
        return Array.isArray(value) && value.every((entry) => typeof entry === "string")
            ? null
            : "must be a list of strings";
    }
    if (typeof defaultValue === "boolean") {
        return typeof value === "boolean" ? null : "must be true or false";
    }
    const min = nonNegativeIntKeys.includes(key) ? 0 : INT32_MIN;
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= INT32_MAX
        ? null
        : min == 0
          ? "must be a whole number of at least 0"
          : "must be a whole number";
}

/** The level of a stored `editForeignIssues` value, undefined if invalid (null / absent: default NONE) */
export function parseForeignIssueEdits(value: unknown): ForeignIssueEdits | undefined {
    if (value === undefined || value === null || value === false) {
        return "NONE";
    }
    if (value === true) {
        return "FIELDS";
    }
    if (typeof value === "string" && FOREIGN_ISSUE_EDIT_STRINGS.includes(value.toUpperCase())) {
        return value.toUpperCase() as ForeignIssueEdits;
    }
    return undefined;
}

/**
 * The stored form of a level: `false`, `true` or `"ALL"` (D4: booleans stay readable by syncs before cohort sync,
 * which reject `"ALL"` and so fail closed)
 */
export function storedForeignIssueEdits(level: ForeignIssueEdits): boolean | string {
    return level == "NONE" ? false : level == "FIELDS" ? true : "ALL";
}

export interface SyncPolicyError {
    /** The invalid key, null if the whole value is invalid (not an object) */
    key: SyncPolicyKey | null;
    message: string;
    /** The stored value, for display */
    value: unknown;
}

/**
 * Why the stored policy is invalid, empty if it is valid. Same rules as `SyncPolicy.parse` in sync-core, which fails
 * closed: with any of these errors the sync does not sync the IMSProject at all and reports `CONFIG_INVALID`.
 * Values the api-public accepts on save are always valid (the template's JTD schema has the same rules); an invalid
 * value can come from an older template, a migration or a direct database write.
 */
export function syncPolicyErrors(stored: unknown): SyncPolicyError[] {
    const policy = storedPolicyObject(stored);
    if (policy === undefined) {
        return [{ key: null, message: "must be a JSON object", value: stored }];
    }
    if (policy === null) {
        return [];
    }
    const errors: SyncPolicyError[] = [];
    for (const key of syncPolicyKeys) {
        const message = policyValueError(key, policy[key]);
        if (message != null) {
            errors.push({ key, message, value: policy[key] });
        }
    }
    return errors;
}

/** Display text of an error, e.g. `exportPolicy "SOMETIMES" must be one of ...` */
export function syncPolicyErrorText(error: SyncPolicyError): string {
    let shown: string;
    try {
        shown = JSON.stringify(error.value) ?? String(error.value);
    } catch {
        shown = String(error.value);
    }
    if (shown.length > 60) {
        shown = shown.slice(0, 57) + "...";
    }
    return `${error.key ?? "The value"} ${shown} ${error.message}`;
}

/**
 * The values the editor shows: the stored keys, and the default for missing keys. A key with an invalid value also
 * shows its default, so the editor stays usable; whether the stored policy is valid at all is told by
 * [syncPolicyErrors] - the sync does **not** use these defaults for an invalid policy, it stops syncing.
 */
export function effectiveSyncPolicy(stored: StoredSyncPolicy): SyncPolicy {
    const result: Record<string, unknown> = { ...defaultSyncPolicy, trustedSyncAccounts: [] };
    const policy = storedPolicyObject(stored);
    if (policy == undefined) {
        return result as unknown as SyncPolicy;
    }
    for (const key of syncPolicyKeys) {
        const value = policy[key];
        if (value === undefined || value === null) {
            continue;
        }
        const defaultValue = defaultSyncPolicy[key];
        const allowed = enumKeys[key];
        if (key === "editForeignIssues") {
            result[key] = parseForeignIssueEdits(value) ?? defaultValue;
        } else if (allowed != undefined) {
            const upper = typeof value === "string" ? value.toUpperCase() : undefined;
            if (upper != undefined && allowed.includes(upper)) {
                result[key] = upper;
            }
        } else if (Array.isArray(defaultValue)) {
            if (Array.isArray(value)) {
                result[key] = value.filter((entry) => typeof entry === "string");
            }
        } else if (typeof value === typeof defaultValue) {
            if (!nonNegativeIntKeys.includes(key) || (value as number) >= 0) {
                result[key] = value;
            }
        }
    }
    return result as unknown as SyncPolicy;
}

/**
 * Returns a new stored policy with one key changed.
 * Keys the user sets are stored explicitly (even when equal to the default), so a deliberate choice survives a
 * later change of the defaults. Unknown keys of the stored value are kept.
 */
export function withPolicyValue<K extends SyncPolicyKey>(
    stored: StoredSyncPolicy,
    key: K,
    value: SyncPolicy[K]
): NonNullable<StoredSyncPolicy> {
    // a value that is not an object (invalid) is replaced
    const storedValue = key === "editForeignIssues" ? storedForeignIssueEdits(value as ForeignIssueEdits) : value;
    return { ...(storedPolicyObject(stored) ?? {}), [key]: storedValue };
}

/** Returns a new stored policy without the given keys, so they take their defaults again */
export function withoutPolicyKeys(stored: StoredSyncPolicy, keys: SyncPolicyKey[]): StoredSyncPolicy {
    if (stored == undefined) {
        return stored;
    }
    const policy = storedPolicyObject(stored);
    if (policy == undefined) {
        // not an object (invalid): nothing to keep
        return null;
    }
    const copy: Record<string, unknown> = { ...policy };
    for (const key of keys) {
        delete copy[key];
    }
    return copy as StoredSyncPolicy;
}

export function isPolicyKeySet(stored: StoredSyncPolicy, key: SyncPolicyKey): boolean {
    const policy = storedPolicyObject(stored);
    return policy != undefined && policy[key] !== undefined && policy[key] !== null;
}

/**
 * True if the JTD schema of a templated field looks like the sync policy schema
 * (`SyncPolicy.JTD_SCHEMA`), so the dedicated editor can be used instead of the generic form.
 */
export function isSyncPolicySchema(name: string, schema: any): boolean {
    if (name !== SYNC_POLICY_FIELD || schema == undefined || typeof schema !== "object") {
        return false;
    }
    const properties = { ...(schema.properties ?? {}), ...(schema.optionalProperties ?? {}) };
    return "exportPolicy" in properties && Array.isArray(properties.exportPolicy?.enum);
}

/**
 * True if the JTD schema of the `sync-policy` field admits the cohort keys (`SyncPolicy.JTD_SCHEMA_COHORT`): `mode`,
 * `maxWritesPerCycle`, `foreignCommentEdits` and `editForeignIssues: "ALL"`. An older template rejects them on save,
 * so the editor offers them only with this schema (and shows stored values anyway).
 */
export function isCohortPolicySchema(schema: any): boolean {
    return admitsKeys(schema, ["mode"]);
}

/** The same for `importAttachments` and `exportAttachments`, which were added to that schema later */
export function isAttachmentPolicySchema(schema: any): boolean {
    return admitsKeys(schema, attachmentPolicyKeys);
}

function admitsKeys(schema: any, keys: readonly string[]): boolean {
    if (schema == undefined || typeof schema !== "object") {
        return false;
    }
    const properties = { ...(schema.properties ?? {}), ...(schema.optionalProperties ?? {}) };
    return keys.every((key) => key in properties);
}

function rank<T extends string>(values: readonly T[], value: T): number {
    return values.indexOf(value);
}

/**
 * The keys in which [next] is less restrictive than [previous] ("widening"), in the order of
 * `SyncPolicy.wideningKeys` (gropius-sync) and `SyncFieldGuardService.policyWidening` (backend). api-public requires
 * ADMIN on the IMS to save a widening; a new IMSProject is compared with the defaults. Both values are read like
 * [effectiveSyncPolicy].
 */
export function syncPolicyWideningKeys(next: StoredSyncPolicy, previous: StoredSyncPolicy): SyncPolicyKey[] {
    const a = effectiveSyncPolicy(next);
    const b = effectiveSyncPolicy(previous);
    const keys: SyncPolicyKey[] = [];
    const exportRank = ["LOCAL_ONLY", "ORIGINALS_ONLY", "ALL"] as const;
    if (rank(exportRank, a.exportPolicy) > rank(exportRank, b.exportPolicy)) keys.push("exportPolicy");
    if (b.direction == "IMPORT_ONLY" && a.direction != "IMPORT_ONLY") keys.push("direction");
    if (a.forwardImported && !b.forwardImported) keys.push("forwardImported");
    if (rank(foreignIssueEditLevels, a.editForeignIssues) > rank(foreignIssueEditLevels, b.editForeignIssues)) {
        keys.push("editForeignIssues");
    }
    if (a.untrustedComments == "IMPORT" && b.untrustedComments != "IMPORT") keys.push("untrustedComments");
    if (!a.trustedSyncAccounts.every((account) => b.trustedSyncAccounts.includes(account))) {
        keys.push("trustedSyncAccounts");
    }
    if (a.originMode == "PLAIN" && b.originMode != "PLAIN") keys.push("originMode");
    if (a.hopLimit > b.hopLimit) keys.push("hopLimit");
    if (a.maxCopies > b.maxCopies) keys.push("maxCopies");
    if (a.maxCreatesPerCycle > b.maxCreatesPerCycle) keys.push("maxCreatesPerCycle");
    if (a.holdCycles < b.holdCycles) keys.push("holdCycles");
    if (a.echoWindowCycles < b.echoWindowCycles) keys.push("echoWindowCycles");
    if (!a.echoMatching && b.echoMatching) keys.push("echoMatching");
    if (!a.resolveRaces && b.resolveRaces) keys.push("resolveRaces");
    if (a.identityPreserving && !b.identityPreserving) keys.push("identityPreserving");
    if (a.mode == "LIVE" && b.mode != "LIVE") keys.push("mode");
    if (a.maxWritesPerCycle > b.maxWritesPerCycle) keys.push("maxWritesPerCycle");
    if (a.foreignCommentEdits == "CORRECTION_NOTE" && b.foreignCommentEdits != "CORRECTION_NOTE") {
        keys.push("foreignCommentEdits");
    }
    if (a.importAttachments != "OFF" && b.importAttachments == "OFF") keys.push("importAttachments");
    if (a.exportAttachments == "UPLOAD" && b.exportAttachments != "UPLOAD") keys.push("exportAttachments");
    return keys;
}

export interface PolicyOption<T extends string> {
    value: T;
    title: string;
    description: string;
}

export const exportPolicyOptions: PolicyOption<ExportPolicy>[] = [
    {
        value: "ORIGINALS_ONLY",
        title: "Originals only (default)",
        description:
            "Content made in this Gropius instance, and originals imported from other projects. " +
            "Copies of copies are never relayed here."
    },
    {
        value: "LOCAL_ONLY",
        title: "Sensitive: local content only",
        description:
            "Only content made by users of this Gropius instance, plus issues a user explicitly published here. " +
            "Nothing the sync imported from elsewhere is ever written to this project."
    },
    {
        value: "ALL",
        title: "Everything",
        description:
            "Everything, including copies the sync imported from other projects. " +
            "Can form replication cycles in multi-instance setups."
    }
];

export const directionOptions: PolicyOption<SyncDirection>[] = [
    { value: "BOTH", title: "Both directions", description: "Import from and export to this project." },
    {
        value: "IMPORT_ONLY",
        title: "Import only",
        description: "Read issues from this project, never write to it."
    },
    {
        value: "EXPORT_ONLY",
        title: "Export only",
        description: "Write issues to this project, never import from it."
    }
];

export const originModeOptions: PolicyOption<OriginMode>[] = [
    { value: "PLAIN", title: "Plain", description: "Origin ids are written to copies as they are." },
    {
        value: "HASHED",
        title: "Hashed",
        description: "Origin ids are hashed before they are written. Obfuscation, not confidentiality."
    }
];

export const untrustedCommentsOptions: PolicyOption<UntrustedCommentsMode>[] = [
    {
        value: "HOLD",
        title: "Hold (default)",
        description:
            "Comments on untrusted copies (matched by content, or marked by an account that is not trusted) are not " +
            "imported; the sync notifies once per copy."
    },
    {
        value: "IMPORT",
        title: "Import",
        description: "Comments on untrusted copies are imported, but never relayed to other IMS projects."
    }
];

export const syncModeOptions: PolicyOption<SyncMode>[] = [
    { value: "LIVE", title: "Live (default)", description: "Sync normally." },
    {
        value: "DRY_RUN",
        title: "Dry run",
        description:
            "Read both sides and compute what would be written, but write nothing except the sync report (shown on " +
            "the Sync page). Nothing is imported or exported; a later live cycle catches up."
    },
    {
        value: "PAUSED",
        title: "Paused",
        description: "Do not sync this IMS project at all. The last report stays; requested actions wait."
    }
];

export const foreignIssueEditsOptions: PolicyOption<ForeignIssueEdits>[] = [
    {
        value: "NONE",
        title: "None (default)",
        description: "Never change native issues the sync did not create."
    },
    {
        value: "FIELDS",
        title: "Fields",
        description: "Also change labels, state, assignees, native fields and links of native issues created by others."
    },
    {
        value: "ALL",
        title: "Everything",
        description:
            "Fields, and also title and description (including the sync section) of native issues created by others, " +
            "e.g. student issues in a cohort repository. Syncs before cohort sync reject this value and stop syncing " +
            "the project."
    }
];

export const foreignCommentEditsOptions: PolicyOption<ForeignCommentEdits>[] = [
    {
        value: "IGNORE",
        title: "Ignore (default)",
        description: "A Gropius edit of a comment the sync did not write natively leaves the native comment as it is."
    },
    {
        value: "CORRECTION_NOTE",
        title: "Correction note",
        description:
            'Post one note "Correction to <link>:" with the new text, and update that note on later edits. More ' +
            "content leaves Gropius."
    }
];

export const importAttachmentsOptions: PolicyOption<ImportAttachments>[] = [
    {
        value: "IMAGES",
        title: "Copy (default)",
        description:
            "Images in the issues and comments of this project are copied to Gropius. Whoever may read the issue in " +
            "Gropius sees them there, also without access to this project."
    },
    {
        value: "OFF",
        title: "Leave alone",
        description:
            "Images are not copied. New texts keep the address of the image in this project, so Gropius only shows it " +
            "if it is public. Images copied before stay."
    }
];

export const exportAttachmentsOptions: PolicyOption<ExportAttachments>[] = [
    {
        value: "UPLOAD",
        title: "Copy where possible (default)",
        description:
            "If the issue tracker can take images from the sync, they are uploaded to this project, and it may be " +
            "impossible to delete them there. If it cannot take images, the issue gets a link to the image in Gropius " +
            "instead, which opens only for users who may see it there."
    },
    {
        value: "LINK",
        title: "Link only",
        description:
            "No images are uploaded. The issue gets a link to the image in Gropius, which opens only for users who may " +
            "see it there. Images uploaded before stay."
    }
];

/** Explanations of the brake fields, shown under "Advanced" */
export const brakeFields: { key: SyncPolicyKey; title: string; description: string; min: number }[] = [
    { key: "hopLimit", title: "Hop limit", description: "Never create copies with more hops than this.", min: 0 },
    {
        key: "maxCopies",
        title: "Max copies per family",
        description: "Native copies of one issue (by origin or content) in this project before the breaker trips.",
        min: 1
    },
    {
        key: "maxCreatesPerCycle",
        title: "Max creates per cycle",
        description: "Issues created in this project in one cycle before outgoing sync is paused.",
        min: 0
    },
    {
        key: "maxWritesPerCycle",
        title: "Max writes per cycle",
        description:
            "Requests that change the IMS (creates, updates, comments, labels, links) in one cycle; further writes " +
            "wait for the next cycle. Bounds label renames and section rewrites of large projects.",
        min: 0
    },
    {
        key: "holdCycles",
        title: "Hold cycles",
        description: "Cycles to hold back suspected copies (unmarked bot items) before exporting them.",
        min: 0
    },
    {
        key: "echoWindowCycles",
        title: "Echo window (cycles)",
        description: "How many cycles back echo matching looks for the item an unmarked copy came from.",
        min: 0
    }
];
