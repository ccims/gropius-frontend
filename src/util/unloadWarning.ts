let running = 0;

function warn(event: Event): void {
    event.preventDefault();
}

/** The browser asks before the page is closed or loaded again while the action is running */
export async function withUnloadWarning<T>(action: () => Promise<T>): Promise<T> {
    if (running++ == 0) {
        window.addEventListener("beforeunload", warn);
    }
    try {
        return await action();
    } finally {
        if (--running == 0) {
            window.removeEventListener("beforeunload", warn);
        }
    }
}
