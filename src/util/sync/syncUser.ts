/**
 * The IMS templated field `sync-user`: the id of the IMSUser the sync acts as on the IMS (gropius-sync
 * `ImsTypeDescriptor.SYNC_USER_FIELD`). The sync reads it only from the IMS, never from an IMSProject. The sync gets
 * the token of this account from the login service, so the IMSUser has to be linked to a Gropius user there.
 */
export const SYNC_USER_FIELD = "sync-user";

/**
 * True if the JTD schema of a templated field references an IMSUser (metadata `gropius-node: IMSUser`, like
 * `sync-user`). The backend only accepts IMSUsers of the same IMS for such fields (`SyncFieldGuardService`).
 */
export function isImsUserFieldSchema(schema: any): boolean {
    return schema != undefined && typeof schema === "object" && schema.metadata?.["gropius-node"] === "IMSUser";
}
