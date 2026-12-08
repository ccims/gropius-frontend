/**
 * The sync policy of an IMSProject, stored as a JSON object in its templated field `sync-policy`.
 * Mirrors `SyncPolicy` in gropius-sync `sync-core/.../policy/SyncPolicy.kt`: missing keys take their defaults,
 * unknown keys are ignored by the sync (and kept by the editor).
 */

/** Name of the templated field of an IMSProject that holds the policy */
export const SYNC_POLICY_FIELD = "sync-policy";

export const syncDirections = ["BOTH", "IMPORT_ONLY", "EXPORT_ONLY"] as const;
export type SyncDirection = (typeof syncDirections)[number];

export const exportPolicies = ["ORIGINALS_ONLY", "LOCAL_ONLY", "ALL"] as const;
export type ExportPolicy = (typeof exportPolicies)[number];

export const originModes = ["PLAIN", "HASHED"] as const;
export type OriginMode = (typeof originModes)[number];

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
}

export type SyncPolicyKey = keyof SyncPolicy;

/** The value of the templated field: null (all defaults) or an object with some of the keys */
export type StoredSyncPolicy = (Partial<SyncPolicy> & Record<string, unknown>) | null | undefined;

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
    resolveRaces: true
});

export const syncPolicyKeys = Object.keys(defaultSyncPolicy) as SyncPolicyKey[];

const enumKeys: Partial<Record<SyncPolicyKey, readonly string[]>> = {
    direction: syncDirections,
    exportPolicy: exportPolicies,
    originMode: originModes
};

/**
 * Reads a stored policy leniently, like `SyncPolicy.parse` in sync-core:
 * enum values case-insensitively, invalid values fall back to the default of the key.
 */
export function effectiveSyncPolicy(stored: StoredSyncPolicy): SyncPolicy {
    const result: Record<string, unknown> = { ...defaultSyncPolicy, trustedSyncAccounts: [] };
    if (stored == undefined || typeof stored !== "object") {
        return result as unknown as SyncPolicy;
    }
    for (const key of syncPolicyKeys) {
        const value = stored[key];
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
    return { ...(stored ?? {}), [key]: value };
}

/** Returns a new stored policy without the given keys, so they take their defaults again */
export function withoutPolicyKeys(stored: StoredSyncPolicy, keys: SyncPolicyKey[]): StoredSyncPolicy {
    if (stored == undefined) {
        return stored;
    }
    const copy: Record<string, unknown> = { ...stored };
    for (const key of keys) {
        delete copy[key];
    }
    return copy as StoredSyncPolicy;
}

export function isPolicyKeySet(stored: StoredSyncPolicy, key: SyncPolicyKey): boolean {
    return stored != undefined && stored[key] !== undefined && stored[key] !== null;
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
