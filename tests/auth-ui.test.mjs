import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import { compileScript, parse } from "vue/compiler-sfc";
import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { ModuleKind, transpileModule } from "typescript";

const require = createRequire(import.meta.url);
const user = { id: 1, name: "migration-user", accessLevel: "user" };

function loadComponent(path, error) {
    const { descriptor } = parse(
        readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
        { filename: path },
    );
    const script = compileScript(descriptor, {
        id: path,
        inlineTemplate: true,
    });
    const exports = {};
    vm.runInNewContext(
        transpileModule(script.content, {
            compilerOptions: { module: ModuleKind.CommonJS },
        }).outputText,
        {
            exports,
            require,
            useRequestHeaders: () => ({}),
            useFetch: () => ({
                data: ref(error ? undefined : user),
                pending: ref(false),
                error: ref(error),
            }),
            useAuth: () => ({
                data: ref({ user }),
                status: ref("authenticated"),
                signIn: () => {},
                signOut: () => {},
            }),
        },
    );
    return exports.default;
}

function render(path, error) {
    const app = createSSRApp(loadComponent(path, error), {
        user,
        error,
        status: error ? "unauthenticated" : "authenticated",
        data: error ? null : { user },
        signIn: () => {},
        signOut: () => {},
    });
    app.component(
        "LoginButton",
        loadComponent("components/LoginButton.vue", error),
    );
    app.component("LazyNuxtLink", (props, { slots }) =>
        h("a", { href: props.to }, slots.default?.()),
    );
    app.component("ClientOnly", (_, { slots }) => h("div", slots.default?.()));
    app.component("EventList", () => h("p", "Event list"));
    return renderToString(app);
}

test("successful Nuxt 4 fetch shows the logged-in user and logout", async () => {
    const html = await render("components/LoginButton.vue", undefined);
    assert.match(html, /Logged in as/);
    assert.match(html, /migration-user/);
    assert.match(html, /Logout/);
    assert.doesNotMatch(html, /Login with Discord/);
});

test("successful Nuxt 4 fetch shows authenticated navigation", async () => {
    const html = await render("components/TopMenu.vue", undefined);
    assert.match(html, /My submissions/);
    assert.match(html, /Submit solution/);
});

test("successful Nuxt 4 fetch shows events on the home page", async () => {
    const html = await render("pages/index.vue", undefined);
    assert.match(html, /Event list/);
    assert.doesNotMatch(html, /you have to login/);
});

test("unauthenticated fetch still shows login controls and welcome text", async () => {
    const error = { statusCode: 403 };
    assert.match(
        await render("components/LoginButton.vue", error),
        /Login with Discord/,
    );
    assert.doesNotMatch(
        await render("components/TopMenu.vue", error),
        /My submissions/,
    );
    assert.match(await render("pages/index.vue", error), /you have to login/);
});
