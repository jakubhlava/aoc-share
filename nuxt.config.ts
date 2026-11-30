import { fileURLToPath } from "node:url";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
    srcDir: ".",
    // Sidebase imports this internal entry, which patched NextAuth versions no longer export.
    alias: {
        "next-auth/core": fileURLToPath(
            new URL("./node_modules/next-auth/core/index.js", import.meta.url),
        ),
    },
    nitro: {
        // Preserve CommonJS interop for NextAuth's Babel helpers and crypto dependencies.
        commonJS: {
            requireReturnsDefault: "preferred",
        },
        externals: {
            inline: ["next-auth"],
        },
    },
    devtools: { enabled: true },
    css: ["~/assets/css/main.css"],
    modules: ["@sidebase/nuxt-auth"],
    auth: {
        originEnvKey: "NEXTAUTH_URL",
        provider: {
            type: "authjs",
        },
    },
    postcss: {
        plugins: {
            tailwindcss: {},
            autoprefixer: {},
        },
    },
});
