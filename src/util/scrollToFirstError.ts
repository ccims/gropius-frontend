import { nextTick } from "vue";

/**
 * Validates a Vuetify form and brings its first invalid input into view, so that its message is visible in a dialog that
 * is longer than the screen
 *
 * @param form the `v-form` component
 */
export async function validateAndShowFirstError(form: any): Promise<void> {
    await form.validate();
    await nextTick();
    const input: HTMLElement | null = form.$el.querySelector(".v-input--error");
    input?.scrollIntoView({ block: "center", behavior: "smooth" });
    input?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
}
