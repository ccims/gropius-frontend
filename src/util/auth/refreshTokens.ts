/** Getting new tokens from the login service, without anything of the store itself */
import axios from "axios";

export interface TokenPair {
    accessToken: string;
    refreshToken: string;
}

/** Before each further attempt if the login service cannot be reached or is busy */
const PAUSES_MS = [500, 1500, 4000];
/**
 * No attempt starts later than this after the first one, as everything else waits meanwhile. An attempt itself has no
 * limit: the login service accepts each refresh token only once, so an answer that comes late is still needed.
 */
const MAX_RETRY_MS = 15 * 1000;

/** Whether the login service refuses the token, so only a new login helps */
export function isRefusal(error: unknown): boolean {
    const status = (error as any)?.response?.status;
    return status == 400 || status == 401;
}

function isTemporary(error: unknown): boolean {
    const status = (error as any)?.response?.status;
    // no status: there was no answer, or it was not the one of the login service
    return status == undefined || status == 429 || status >= 500;
}

/**
 * Tries again a few times if that can help. Fails with the last error.
 *
 * @param isNeeded asked before each further attempt, as the user can log out in the meantime
 */
export async function refreshTokens(refreshToken: string, isNeeded: () => boolean): Promise<TokenPair> {
    const startedAt = Date.now();
    for (let attempt = 0; ; attempt++) {
        try {
            const { data } = await axios.post("/auth/oauth/token", {
                grant_type: "refresh_token",
                refresh_token: refreshToken,
                client_id: "gropius-auth-client"
            });
            if (typeof data?.access_token != "string" || typeof data?.refresh_token != "string") {
                throw new SyntaxError("The answer has no tokens");
            }
            return { accessToken: data.access_token, refreshToken: data.refresh_token };
        } catch (error) {
            const pause = PAUSES_MS[attempt];
            if (!isTemporary(error) || pause == undefined || Date.now() + pause > startedAt + MAX_RETRY_MS) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, pause));
            if (!isNeeded()) {
                throw error;
            }
        }
    }
}
