/** Messages of fetch and axios if there was no answer at all: Chromium, Firefox, Safari, axios */
const NO_CONNECTION =
    /failed to fetch|networkerror|load failed|network connection|connection appears|network error|timeout/i;

/**
 * Describes why a request (GraphQL or REST) failed, as text for the user
 *
 * The messages of GraphQL errors name the missing permission or the rule, so the first one is the text. The message of
 * the error itself is not: for an answer of e.g. a proxy it has the whole request with its variables. Log the error in
 * addition, as the text leaves out the details.
 */
export function requestErrorMessage(error: unknown): string {
    const { response, code } = (error ?? {}) as { response?: { status?: number; errors?: unknown }; code?: unknown };
    const errors: any[] = Array.isArray(response?.errors) ? response.errors : [];
    const message = errors.map((entry) => String(entry?.message ?? "")).find((text) => text.length > 0);
    if (message != undefined) {
        return message;
    }
    if (response != undefined) {
        const { status } = response;
        const text =
            status != undefined && status >= 400 && status < 500
                ? "The server refused the request"
                : "The server did not answer properly";
        return status == undefined ? text : `${text} (status code ${status})`;
    }
    const ownMessage = error instanceof Error ? error.message : String(error);
    if (
        code == "ERR_NETWORK" ||
        code == "ECONNABORTED" ||
        (error instanceof TypeError && NO_CONNECTION.test(ownMessage))
    ) {
        return "There is no connection to the server";
    }
    // the answer has a good status, but is e.g. the page of a proxy
    if (error instanceof SyntaxError || ownMessage.startsWith("Invalid execution result")) {
        return "The server did not answer properly";
    }
    return ownMessage;
}
