/**
 * The URL fields of an IMS (`<type>-url`, `<type>-api-url`). The sync and the login service accept absolute http(s) URLs
 * without credentials, query and fragment (sync-core `UrlRules.validateConfigured`, login service `normalizeBaseUrl`);
 * an IMS with another value is not synced, so the forms check the same rules.
 */

/** True for a templated field schema of a URL: `{"type": "string", "metadata": {"format": "uri"}}` */
export function isImsUrlFieldSchema(schema: any): boolean {
    return schema?.type === "string" && schema.metadata?.format === "uri";
}

/** The stored form: no surrounding whitespace, no trailing slashes; null for an empty optional field */
export function normalizeImsUrl(value: unknown, nullable: boolean): string | null {
    const url = typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";
    return url === "" && nullable ? null : url;
}

/** Vuetify rule of a URL field */
export function imsUrlRule(value: unknown, nullable: boolean): true | string {
    const url = normalizeImsUrl(value, false)!;
    if (url === "") {
        return nullable || "This field is required";
    }
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return "Must be a URL like https://example.org";
    }
    // `new URL` repairs e.g. `https:example.org` and spaces, the sync does not
    if (!/^https?:\/\/[^/]/i.test(url) || /\s/.test(url)) {
        return "Must be a URL like https://example.org";
    }
    if (parsed.username || parsed.password || /[?#]/.test(url)) {
        return "Must not contain credentials, a query or a fragment";
    }
    return true;
}
