import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { ModuleKind, transpileModule } from "typescript";

const require = createRequire(import.meta.url);
const authRoot = dirname(require.resolve("next-auth"));
const { default: parseProviders } = require(
    join(authRoot, "core/lib/providers.js"),
);
const { openidClient } = require(join(authRoot, "core/lib/oauth/client.js"));
const source = readFileSync(
    new URL("../server/api/auth/[...].ts", import.meta.url),
    "utf8",
);
const compiled = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS },
}).outputText;
const exports = {};
vm.runInNewContext(compiled, {
    exports,
    require: (id) =>
        id === "#auth"
            ? { NuxtAuthHandler: (options) => options }
            : require(id),
    process: {
        env: { DISCORD_CLIENT_ID: "test", DISCORD_CLIENT_SECRET: "test" },
    },
});
const { provider } = parseProviders({
    providers: exports.default.providers,
    providerId: "discord",
    url: "https://example.com/api/auth",
});

test("Discord callback accepts its issuer and exchanges the code", async () => {
    const client = await openidClient({ provider });
    client.grant = (body) => {
        assert.equal(body.code, "test-code");
        return Promise.resolve({ access_token: "test-token" });
    };
    const tokens = await client.oauthCallback(
        provider.callbackUrl,
        { code: "test-code", state: "test-state", iss: "https://discord.com" },
        { state: "test-state" },
    );
    assert.equal(tokens.access_token, "test-token");
});

test("Discord callback rejects a different issuer", async () => {
    const client = await openidClient({ provider });
    await assert.rejects(
        client.oauthCallback(
            provider.callbackUrl,
            {
                code: "test-code",
                state: "test-state",
                iss: "https://other.test",
            },
            { state: "test-state" },
        ),
        /iss mismatch/,
    );
});
