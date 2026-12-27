import { useAppStore } from "@/store/app";
import { RESTART_STATE, finishLogin } from "@/util/loginFlow";
import { type OAuthRespose, startLogin } from "@/util/oauth";
import axios from "axios";
import type { RouteLocationNormalized, RouteLocationRaw } from "vue-router";
import router from "@/router/index";

export async function onLoginEnter(
    to: RouteLocationNormalized,
    from: RouteLocationNormalized
): Promise<RouteLocationRaw | boolean> {
    const store = useAppStore();
    store.loginError = undefined;
    const result = await finishLogin(to.query, async (code) => {
        const tokenResponse: OAuthRespose = (
            await axios.post("/auth/oauth/token", {
                grant_type: "authorization_code",
                client_id: "gropius-auth-client",
                code,
                code_verifier: store.codeVerifier
            })
        ).data;
        await store.setNewTokenPair(tokenResponse.access_token, tokenResponse.refresh_token);
        return await store.isLoggedIn();
    });

    // the target is kept until the login succeeds
    const redirectTo = store.redirectTo || "/";
    if (result == "done") {
        store.redirectTo = "";
        return {
            ...router.resolve(redirectTo),
            replace: true
        };
    }
    if (result == "restart") {
        await startLogin(redirectTo, RESTART_STATE);
        return false;
    }
    store.loginError = result.error;
    return true;
}

export async function onAnyEnter(
    to: RouteLocationNormalized,
    from: RouteLocationNormalized
): Promise<RouteLocationRaw | boolean> {
    if (to.name == "login") {
        return true;
    }
    const result = await authorizeIfRequired(to);
    if (from.name !== to.name && result === true) {
        useAppStore().validateLegalInformation();
    }
    return result;
}

export async function authorizeIfRequired(to: RouteLocationNormalized): Promise<boolean> {
    const store = useAppStore();
    if (!(await store.isLoggedIn())) {
        await startLogin(to.fullPath);
        return false;
    } else {
        await store.validateUser();
    }
    return true;
}
