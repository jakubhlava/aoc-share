import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

// Exercise the actual production bundle, replacing only Discord and database I/O.
for (const secure of [false, true]) {
    test(`production login, reload, API access and logout (${
        secure ? "HTTPS proxy" : "HTTP"
    })`, async () => {
        let tokenRequests = 0;
        let announcements = 0;
        const discord = createServer(async (req, res) => {
            res.setHeader("Content-Type", "application/json");
            if (req.url === "/webhook") {
                announcements++;
                res.end("{}");
            } else if (req.url === "/token") {
                let body = "";
                for await (const chunk of req) body += chunk;
                assert.equal(
                    new URLSearchParams(body).get("code"),
                    "test-code",
                );
                tokenRequests++;
                res.end(
                    JSON.stringify({
                        access_token: "test-access-token",
                        token_type: "Bearer",
                        expires_in: 3600,
                    }),
                );
            } else {
                assert.equal(
                    req.headers.authorization,
                    "Bearer test-access-token",
                );
                res.end(
                    JSON.stringify({
                        id: "123456789",
                        username: "migration-user",
                        discriminator: "0",
                        avatar: null,
                        email: "test@example.com",
                    }),
                );
            }
        });
        discord.listen(0, "127.0.0.1");
        await once(discord, "listening");
        let child;
        let base;
        let logs = "";
        const origin = secure ? "https://aoc.example" : "http://localhost:3199";
        const cookies = new Map();
        async function start() {
            logs = "";
            child = spawn(
                process.execPath,
                [
                    "--import",
                    "./tests/fixtures/production-services.mjs",
                    ".output/server/index.mjs",
                ],
                {
                    env: {
                        ...process.env,
                        NODE_ENV: "production",
                        PORT: "3199",
                        HOST: "127.0.0.1",
                        NEXTAUTH_URL: origin,
                        NUXT_AUTH_SECRET: "production-test-secret",
                        DISCORD_CLIENT_ID: "test-client",
                        DISCORD_CLIENT_SECRET: "test-secret",
                        DISCORD_ANNOUNCE_WEBHOOK: `http://127.0.0.1:${
                            discord.address().port
                        }/webhook`,
                        TEST_DISCORD_URL: `http://127.0.0.1:${
                            discord.address().port
                        }`,
                    },
                    stdio: ["ignore", "pipe", "pipe"],
                },
            );
            child.stdout.on("data", (chunk) => {
                logs += chunk;
            });
            child.stderr.on("data", (chunk) => {
                logs += chunk;
            });
            for (let i = 0; !logs.includes("Listening") && i < 200; i++) {
                if (child.exitCode !== null) throw new Error(logs);
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
            assert.match(logs, /Listening/);
            base = "http://127.0.0.1:3199";
        }
        async function stop() {
            if (child && child.exitCode === null) {
                child.kill();
                await once(child, "exit");
            }
        }
        async function request(path, options = {}) {
            const response = await fetch(base + path, {
                redirect: "manual",
                ...options,
                headers: {
                    cookie: [...cookies]
                        .map(([key, value]) => `${key}=${value}`)
                        .join("; "),
                    "x-forwarded-proto": secure ? "https" : "http",
                    "x-forwarded-host": new URL(origin).host,
                    ...options.headers,
                },
            });
            for (const cookie of response.headers.getSetCookie()) {
                const [pair] = cookie.split(";");
                const index = pair.indexOf("=");
                const name = pair.slice(0, index);
                const value = pair.slice(index + 1);
                if (value) cookies.set(name, value);
                else cookies.delete(name);
            }
            return response;
        }
        const jsonPost = (body) => ({
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        try {
            await start();
            assert.deepEqual(
                await (await request("/api/auth/session")).json(),
                {},
            );
            assert.equal((await request("/api/user/info")).status, 403);
            assert.equal(
                (await request("/api/submission/submit", jsonPost({}))).status,
                403,
            );
            assert.equal(
                (await request("/api/admin/testwebhook", jsonPost({}))).status,
                403,
            );
            assert.match(
                await (await request("/")).text(),
                /you have to login/,
            );
            assert.equal(
                (await (await request("/api/events/list")).json()).length,
                2,
            );

            const { csrfToken } = await (
                await request("/api/auth/csrf")
            ).json();
            const signin = await (
                await request("/api/auth/signin/discord", {
                    method: "POST",
                    headers: {
                        "content-type": "application/x-www-form-urlencoded",
                    },
                    body: new URLSearchParams({
                        csrfToken,
                        callbackUrl: origin + "/",
                        json: "true",
                    }),
                })
            ).json();
            const authorize = new URL(signin.url);
            assert.equal(authorize.origin, "https://discord.com");
            assert.equal(
                authorize.searchParams.get("redirect_uri"),
                origin + "/api/auth/callback/discord",
            );
            const callback = await request(
                "/api/auth/callback/discord?" +
                    new URLSearchParams({
                        code: "test-code",
                        state: authorize.searchParams.get("state"),
                        iss: "https://discord.com",
                    }),
            );
            assert.equal(callback.status, 302, logs);
            assert.equal(callback.headers.get("location"), origin + "/", logs);
            assert.equal(tokenRequests, 1);
            const sessionCookie = callback.headers
                .getSetCookie()
                .find((cookie) => cookie.includes("next-auth.session-token="));
            assert.ok(sessionCookie, logs);
            assert.match(sessionCookie, /HttpOnly/i);
            assert.match(sessionCookie, /SameSite=Lax/i);
            assert.equal(/; Secure/i.test(sessionCookie), secure);

            assert.equal(
                (await (await request("/api/auth/session")).json()).user.name,
                "migration-user",
            );
            const user = await (await request("/api/user/info")).json();
            assert.equal(user.name, "migration-user");
            const home = await (await request("/")).text();
            assert.match(home, /Events:/);
            assert.doesNotMatch(home, /you have to login/);
            assert.equal(
                (
                    await (
                        await request(
                            "/api/user/update",
                            jsonPost({ preferredLanguage: "javascript" }),
                        )
                    ).json()
                ).preferredLanguage,
                "javascript",
            );
            const submitted = await (
                await request(
                    "/api/submission/submit",
                    jsonPost({
                        language: "javascript",
                        content: "console.log(1)",
                        description: "Migration check",
                        day: 1,
                        event: 2025,
                    }),
                )
            ).json();
            assert.equal(submitted.userId, user.id);
            assert.equal(announcements, 1);
            assert.equal(
                (
                    await (
                        await request("/api/events/2025/submissions/my")
                    ).json()
                ).length,
                1,
            );
            assert.equal(
                (await (await request("/api/events/2025/submissions")).json())
                    .length,
                2,
            );
            assert.equal(
                (
                    await request(
                        "/api/submission/1/edit",
                        jsonPost({
                            language: "python",
                            content: "no",
                            description: "",
                        }),
                    )
                ).status,
                404,
            );
            assert.equal(
                (
                    await request(
                        `/api/submission/${submitted.id}/edit`,
                        jsonPost({
                            language: "javascript",
                            content: "console.log(2)",
                            description: "Edited",
                        }),
                    )
                ).status,
                200,
            );
            assert.equal(
                (
                    await (
                        await request(`/api/submission/${submitted.id}`)
                    ).json()
                ).content,
                "console.log(2)",
            );
            for (const path of [
                "/events/2025",
                "/submissions/my/2025",
                "/submit",
                `/submission/${submitted.id}`,
                `/submission/${submitted.id}/edit`,
            ]) {
                assert.equal((await request(path)).status, 200, path);
            }
            assert.equal(
                (
                    await request(
                        `/api/submission/${submitted.id}/delete`,
                        jsonPost({}),
                    )
                ).status,
                200,
            );
            assert.equal(
                (await request(`/api/submission/${submitted.id}`)).status,
                404,
            );

            assert.doesNotMatch(logs, /\[next-auth\]\[error\]/);
            await stop();
            await start();
            assert.equal(
                (await (await request("/api/auth/session")).json()).user.name,
                "migration-user",
                "session survives server restart",
            );
            const logoutCsrf = await (await request("/api/auth/csrf")).json();
            await request("/api/auth/signout", {
                method: "POST",
                headers: {
                    "content-type": "application/x-www-form-urlencoded",
                },
                body: new URLSearchParams({
                    csrfToken: logoutCsrf.csrfToken,
                    callbackUrl: origin + "/",
                    json: "true",
                }),
            });
            assert.deepEqual(
                await (await request("/api/auth/session")).json(),
                {},
            );
            assert.equal((await request("/api/user/info")).status, 403);
            assert.doesNotMatch(logs, /\[next-auth\]\[error\]/);
        } finally {
            await stop();
            discord.closeAllConnections();
            await new Promise((resolve) => discord.close(resolve));
        }
    });
}
