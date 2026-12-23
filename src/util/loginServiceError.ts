/** Longest reason shown to the user */
const MAX_REASON = 500;

/**
 * The reason the login service gives for refusing a request (4xx, NestJS form `{statusCode, message}` with a text or a list
 * of texts), as plain text; undefined for other errors, whose text does not help the user ("Internal server error")
 */
export function loginServiceErrorReason(error: unknown): string | undefined {
    const response = (error as any)?.response;
    if (!(response?.status >= 400 && response.status < 500)) {
        return undefined;
    }
    const message = response.data?.message;
    const texts = (Array.isArray(message) ? message : [message]).filter((entry) => typeof entry === "string");
    const reason = texts.join("; ").replace(/\s+/g, " ").trim();
    return reason.length > MAX_REASON ? `${reason.slice(0, MAX_REASON)}…` : reason || undefined;
}

/** Message for `withErrorMessage` around a request to the login service: [message], with the reason if it gives one */
export function withLoginServiceReason(message: string): (error: unknown) => string {
    return (error) => {
        const reason = loginServiceErrorReason(error);
        return reason == undefined ? message : `${message}: ${reason}`;
    };
}
