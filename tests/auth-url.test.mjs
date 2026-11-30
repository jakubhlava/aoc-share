import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const file = new URL("../server/plugins/auth-url.ts", import.meta.url);
for (const [input, expected] of [
    ["https://example.com", "https://example.com/api/auth"],
    ["https://example.com/", "https://example.com/api/auth"],
    ["https://example.com/api/auth", "https://example.com/api/auth"],
    ["https://example.com/custom/auth", "https://example.com/custom/auth"],
    [undefined, undefined],
]) {
    const env = input === undefined ? {} : { NEXTAUTH_URL: input };
    vm.runInNewContext(
        readFileSync(file, "utf8").replace("export default", ""),
        {
            defineNitroPlugin: (plugin) => plugin(),
            process: { env },
            URL,
        },
    );
    assert.equal(env.NEXTAUTH_URL, expected);
}
