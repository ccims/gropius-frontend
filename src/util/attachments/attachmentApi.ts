/** GraphQL operations for attachments. The bytes are transferred by `attachmentClient.ts` */
import { shallowRef } from "vue";
import { ClientError } from "graphql-request";
import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import type { AttachmentLimits } from "./attachmentError";

const attachmentLimitsQuery = graphql(`
    query attachmentLimits {
        attachmentLimits {
            maxBytes
            contentTypes
        }
    }
`);

/** Limits for uploads; null: this installation has no storage for images; undefined: not known (yet) */
export const attachmentLimits = shallowRef<AttachmentLimits | null>();

let loading: Promise<void> | undefined;

/** Loads `attachmentLimits` once per page load. Never fails: without an answer the server decides about each upload */
export function loadAttachmentLimits(): Promise<void> {
    loading ??= requestThrow(attachmentLimitsQuery)
        .then((result) => {
            attachmentLimits.value = result.attachmentLimits ?? null;
        })
        .catch((error: unknown) => {
            if (
                error instanceof ClientError &&
                error.response.errors?.some((entry) => entry.message.includes("attachmentLimits"))
            ) {
                // a backend from before attachments
                attachmentLimits.value = null;
            } else {
                loading = undefined;
            }
        });
    return loading;
}
