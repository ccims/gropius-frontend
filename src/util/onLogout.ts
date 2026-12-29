const actions = new Set<() => void>();

/** For everything that is kept outside of the store, but belongs to the user */
export function onLogout(action: () => void): void {
    actions.add(action);
}

export function runLogoutActions(): void {
    actions.forEach((action) => action());
}
