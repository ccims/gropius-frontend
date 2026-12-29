/** What to do after the login service has sent the user back, without anything of the page itself */
import { requestErrorMessage } from "./requestError";

export type LoginResult =
    /** The user is logged in */
    | "done"
    /** The code is too old or used already, which a new login solves */
    | "restart"
    /** Nothing happens until the user tries again: every attempt counts for the rate limit of the login service */
    | { error: string };

export interface LoginQuery {
    code?: unknown;
    state?: unknown;
    error?: unknown;
}

/** The state of the authorization for a login that is a restart: only one restart happens without the user */
export const RESTART_STATE = JSON.stringify({ restart: true });

/** @param logIn requests the tokens, returns whether the user is logged in then */
export async function finishLogin(query: LoginQuery, logIn: (code: string) => Promise<boolean>): Promise<LoginResult> {
    const { code } = query;
    if (typeof code != "string" || code == "") {
        return { error: query.error == undefined ? "You are not logged in" : "The login service refused the login" };
    }
    try {
        return (await logIn(code)) ? "done" : { error: "The login service did not confirm the login" };
    } catch (error) {
        console.error(error);
        const response = (error as any)?.response;
        if (response?.status == 429) {
            return { error: "There were too many attempts to log in. Wait a minute before you try again" };
        }
        if (response?.data?.error == "invalid_grant") {
            return query.state == RESTART_STATE ? { error: "The login is not valid any more" } : "restart";
        }
        return { error: requestErrorMessage(error) };
    }
}
