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

export interface SyncPolicy {
    direction: SyncDirection;
    exportPolicy: ExportPolicy;
    forwardImported: boolean;
    identityPreserving: boolean;
    originMode: OriginMode;
    trustedSyncAccounts: string[];
    editForeignIssues: boolean;
    hopLimit: number;
    maxCopies: number;
    maxCreatesPerCycle: number;
    holdCycles: number;
    echoWindowCycles: number;
    echoMatching: boolean;
    resolveRaces: boolean;
    untrustedComments: UntrustedCommentsMode;
}

export type SyncPolicyKey = keyof SyncPolicy;

/**
 * The value of the templated field: null (all defaults) or an object with some of the keys.
 * The sync also accepts a string holding such an object; any other value is invalid ([syncPolicyErrors]).
 */
export type StoredSyncPolicy = (Partial<SyncPolicy> & Record<string, unknown>) | string | null | undefined;

export const defaultSyncPolicy: Readonly<SyncPolicy> = Object.freeze({
    direction: "BOTH",
    exportPolicy: "ORIGINALS_ONLY",
    forwardImported: true,
    identityPreserving: true,
    originMode: "PLAIN",
    trustedSyncAccounts: [],
    editForeignIssues: false,
    hopLimit: 6,
    maxCopies: 2,
    maxCreatesPerCycle: 50,
    holdCycles: 2,
    echoWindowCycles: 5,
    echoMatching: true,
    resolveRaces: true,
    untrustedComments: "HOLD"
});

export const syncPolicyKeys = Object.keys(defaultSyncPolicy) as SyncPolicyKey[];

const enumKeys: Partial<Record<SyncPolicyKey, readonly string[]>> = {
    direction: syncDirections,
    exportPolicy: exportPolicies,
    originMode: originModes,
    untrustedComments: untrustedCommentsModes
};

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
    return typeof value === "number" && Number.isInteger(value) && value >= INT32_MIN && value <= INT32_MAX
        ? null
        : "must be a whole number";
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
        if (allowed != undefined) {
            const upper = typeof value === "string" ? value.toUpperCase() : undefined;
            if (upper != undefined && allowed.includes(upper)) {
                result[key] = upper;
            }
        } else if (Array.isArray(defaultValue)) {
            if (Array.isArray(value)) {
                result[key] = value.filter((entry) => typeof entry === "string");
            }
        } else if (typeof value === typeof defaultValue) {
            result[key] = value;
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
    return { ...(storedPolicyObject(stored) ?? {}), [key]: value };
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
