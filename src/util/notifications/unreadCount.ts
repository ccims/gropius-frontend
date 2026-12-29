import { ref } from "vue";

/** The number of unread notifications, separate from where it comes from */
export function createUnreadCount(load: () => Promise<number>, isUnsupported: (error: unknown) => boolean) {
    const count = ref(0);
    /** Whether the backend has notifications, undefined until it answered */
    const available = ref<boolean>();
    /**
     * Changes whenever the number was asked for. The number does not tell whether something is new: an entry that is
     * unread already may have got another event, and it ends at 100.
     */
    const refreshes = ref(0);
    /** Of two answers only the one that was asked for last counts, also if it is the faster one */
    let version = 0;

    /** After a change that already returned the new number */
    function set(value: number) {
        version++;
        count.value = value;
        available.value = true;
    }

    /** Never fails: the next attempt follows soon, and a message would only disturb */
    async function refresh(): Promise<void> {
        if (available.value === false) {
            return;
        }
        const own = ++version;
        try {
            const value = await load();
            if (own == version) {
                count.value = value;
                available.value = true;
                refreshes.value++;
            }
        } catch (error) {
            if (own == version && isUnsupported(error)) {
                available.value = false;
            } else {
                console.warn(error);
            }
        }
    }

    /** For another user */
    function reset() {
        version++;
        count.value = 0;
        available.value = undefined;
    }

    return { count, available, refreshes, set, refresh, reset };
}
