/**
 * main.ts
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

// Components
import "unfonts.css";
import "@/styles/mobile.scss";
import App from "./App.vue";

// Composables
import { createApp } from "vue";

// Plugins
import { registerPlugins } from "@/plugins";

// Utilities
import { enableTouchTooltips } from "@/util/touchTooltips";

const app = createApp(App);

registerPlugins(app);
enableTouchTooltips();

app.mount("#app");
