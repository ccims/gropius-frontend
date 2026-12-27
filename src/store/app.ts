import { defineStore } from "pinia";
import { useLocalStorage } from "@vueuse/core";
import { jwtDecode } from "jwt-decode";
import { pushErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import { Mutex } from "async-mutex";
import { shallowRef } from "vue";
import { runLogoutActions } from "@/util/onLogout";
import { TokenScope } from "@/util/oauth";
import { isRefusal, refreshTokens } from "@/util/auth/refreshTokens";
import { requestErrorMessage } from "@/util/requestError";
import type { BaseLegalInformationInfoFragment, CurrentUserInfoFragment } from "@/gql/graphql";
import { request, requestThrow } from "@/gql/client";
import { graphql } from "@/gql";

export interface GlobalUserPermissions {
    canCreateProjects: boolean;
    canCreateComponents: boolean;
    canCreateIMSs: boolean;
    canCreateTemplates: boolean;
}

const getCurrentUserQuery = graphql(`
    query getCurrentUser {
        currentUser {
            ...CurrentUserInfo
        }

        canCreateProjects: hasGlobalPermission(permission: CAN_CREATE_PROJECTS)
        canCreateComponents: hasGlobalPermission(permission: CAN_CREATE_COMPONENTS)
        canCreateIMSs: hasGlobalPermission(permission: CAN_CREATE_IMSS)
        canCreateTemplates: hasGlobalPermission(permission: CAN_CREATE_TEMPLATES)
        accessibleIMSs: imss(first: 1) {
            nodes {
                id
            }
        }
    }
`);

const legalInformationQuery = graphql(`
    query legalInformation {
        legalInformation(orderBy: [{ field: PRIORITY, direction: ASC }]) {
            nodes {
                ...BaseLegalInformationInfo
            }
        }
    }
`);

/** After all attempts to renew the tokens failed. Until then the old ones are used. */
const TOKEN_REFRESH_PAUSE_MS = 10 * 1000;

export const useAppStore = defineStore("app", {
    state: () => ({
        tokenRefreshLock: shallowRef(new Mutex()),
        accessTokenLock: shallowRef(new Mutex()),
        user: undefined as undefined | (CurrentUserInfoFragment & GlobalUserPermissions),
        hasAccessibleIMSs: false,
        accessToken: "",
        refreshToken: "",
        accessTokenValidUntil: 0,
        // After a failure that says nothing about the tokens
        nextTokenRefresh: 0,
        codeVerifier: useLocalStorage<string>("gropiusFrontend__codeVerifier", ""),
        errors: [] as string[],
        visibleTimelineItems: useLocalStorage<number[]>("gropiusFrontend__visibleTimelineItems", [0, 1] as number[]),
        // The path the user should be redirected to after a successful login
        redirectTo: useLocalStorage<string>("gropiusFrontend__redirectTo", ""),
        // Why the last login failed, for the page that is shown then
        loginError: undefined as undefined | string,
        legalInformation: undefined as undefined | BaseLegalInformationInfoFragment[]
    }),
    getters: {
        canAccessIMSs(): boolean {
            return this.user != undefined && (this.user.canCreateIMSs || this.hasAccessibleIMSs);
        },
        tokenValidityDuration(): number {
            if (!this.accessToken) {
                return 0;
            }
            const payload = jwtDecode(this.accessToken);
            const exp = payload.exp;
            if (exp === undefined) {
                return Infinity;
            }
            const nbf = payload.nbf ?? payload.iat ?? Date.now() / 1000;
            return (exp - nbf) * 1000;
        }
    },
    actions: {
        async setNewTokenPair(accessToken: string, refreshToken: string): Promise<void> {
            this.accessToken = accessToken;
            this.refreshToken = refreshToken;
            this.accessTokenValidUntil = this.tokenValidityDuration + Date.now() - 30 * 1000;
            await this.validateUser();
        },
        logout(): void {
            this.user = undefined;
            this.hasAccessibleIMSs = false;
            this.accessToken = "";
            this.refreshToken = "";
            this.redirectTo = "";
            runLogoutActions();
        },
        async validateUser(): Promise<void> {
            if (!(await this.isLoggedIn())) {
                this.user = undefined;
                this.hasAccessibleIMSs = false;
            } else if (this.user == undefined || Date.now() < this.accessTokenValidUntil) {
                // with an old token that could not be renewed yet, the server would not know the user
                const res = await request(getCurrentUserQuery, {});
                if (res?.currentUser) {
                    this.hasAccessibleIMSs = res.accessibleIMSs.nodes.length > 0;
                    this.user = {
                        ...res.currentUser,
                        canCreateProjects: res.canCreateProjects,
                        canCreateComponents: res.canCreateComponents,
                        canCreateIMSs: res.canCreateIMSs,
                        canCreateTemplates: res.canCreateTemplates
                    };
                } else {
                    this.user = undefined;
                    this.hasAccessibleIMSs = false;
                }
            }
        },
        async forceTokenRefresh(): Promise<void> {
            await this.tokenRefreshLock.runExclusive(async () => {
                const used = this.refreshToken;
                // the ones that waited for a failed attempt do not each try again
                if (!used || Date.now() < this.nextTokenRefresh) {
                    return;
                }
                const isNeeded = () => this.refreshToken == used;
                try {
                    const tokens = await refreshTokens(used, isNeeded);
                    if (isNeeded()) {
                        this.accessToken = tokens.accessToken;
                        this.refreshToken = tokens.refreshToken;
                        this.accessTokenValidUntil = this.tokenValidityDuration + Date.now() - 30 * 1000;
                    }
                } catch (error) {
                    console.error(error);
                    if (!isNeeded()) {
                        return;
                    }
                    if (isRefusal(error)) {
                        this.accessToken = "";
                        this.refreshToken = "";
                        pushErrorMessage(
                            "You are logged out because the login could not be renewed. Please log in again."
                        );
                    } else {
                        // without the tokens the user would have to log in, and would lose what is not saved
                        this.nextTokenRefresh = Date.now() + TOKEN_REFRESH_PAUSE_MS;
                        pushErrorMessage(`The login could not be renewed yet: ${requestErrorMessage(error)}`);
                    }
                }
            });
        },
        async getAccessToken(): Promise<string | undefined> {
            return await this.accessTokenLock.runExclusive(async () => {
                if (!this.refreshToken || !this.accessToken) {
                    return undefined;
                }
                const decoded = jwtDecode(this.accessToken);
                if (
                    (decoded.exp != undefined && decoded.exp * 1000 - Date.now() < 30 * 1000) ||
                    this.accessTokenValidUntil < Date.now()
                ) {
                    try {
                        await this.forceTokenRefresh();
                    } catch (err) {
                        return undefined;
                    }
                }
                return this.accessToken!;
            });
        },
        async isLoggedIn(): Promise<boolean> {
            try {
                return (await this.getValidTokenScopes()).includes(TokenScope.BACKEND);
            } catch {
                return false;
            }
        },
        async getValidTokenScopes(): Promise<TokenScope[]> {
            try {
                const token = await this.getAccessToken();
                if (token == undefined) {
                    return [];
                }
                const payload = jwtDecode(token);
                const audience = payload.aud;
                if (typeof audience == "string") {
                    return [audience as TokenScope];
                }
                return audience as TokenScope[];
            } catch {
                return [];
            }
        },
        async updateLegalInformation(): Promise<void> {
            const res = await withErrorMessage(async () => {
                return await requestThrow(legalInformationQuery, {});
            }, "Error fetching legal information");
            this.legalInformation = res.legalInformation.nodes;
        },
        async validateLegalInformation(): Promise<void> {
            if (this.legalInformation === undefined) {
                await this.updateLegalInformation();
            }
        },
        pushError(error: string) {
            this.errors = [...this.errors, error];
        },
        popError(): string | undefined {
            return this.errors.pop();
        }
    }
});
