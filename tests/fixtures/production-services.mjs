// Isolated external services for the built-server tests; never load this in deployment.
import { createRequire } from "node:module";
import { resolve } from "node:path";
const outputRequire = createRequire(resolve(".output/server/index.mjs"));
const openid = outputRequire("openid-client");
const OriginalIssuer = openid.Issuer;
openid.Issuer = class extends OriginalIssuer {
    constructor(metadata) {
        super({
            ...metadata,
            token_endpoint: `${process.env.TEST_DISCORD_URL}/token`,
            userinfo_endpoint: `${process.env.TEST_DISCORD_URL}/userinfo`,
        });
    }
};

const users = [
    {
        id: 1,
        name: "another-user",
        displayName: null,
        accessLevel: "user",
        preferredLanguage: "python",
    },
];
const submissions = [
    {
        id: 1,
        userId: 1,
        eventId: 2025,
        day: 1,
        language: "python",
        content: "print(1)",
        description: "Another user's solution",
    },
];
const matches = (row, where = {}) =>
    Object.entries(where).every(([key, value]) =>
        key === "user"
            ? users.find((user) => user.id === row.userId)?.name === value.name
            : row[key] === value,
    );
const withUser = (row) =>
    row && { ...row, user: users.find((user) => user.id === row.userId) };

outputRequire("@prisma/client").PrismaClient = class {
    user = {
        findFirst: ({ where }) =>
            users.find((row) => matches(row, where)) ?? null,
        create: ({ data }) => {
            const row = {
                id: users.length + 1,
                displayName: null,
                preferredLanguage: "python",
                ...data,
            };
            users.push(row);
            return row;
        },
        update: ({ where, data }) =>
            Object.assign(
                users.find((row) => matches(row, where)),
                data,
            ),
    };

    event = {
        findMany: () => [{ year: 2024 }, { year: 2025 }],
    };

    submission = {
        findMany: ({ where }) =>
            submissions.filter((row) => matches(row, where)).map(withUser),
        findFirst: ({ where }) =>
            withUser(submissions.find((row) => matches(row, where))) ?? null,
        create: ({ data }) => {
            const row = {
                id: Math.max(0, ...submissions.map((item) => item.id)) + 1,
                ...data,
            };
            submissions.push(row);
            return row;
        },
        update: ({ where, data }) =>
            Object.assign(
                submissions.find((row) => matches(row, where)),
                data,
            ),
        delete: ({ where }) => {
            const index = submissions.findIndex((row) => matches(row, where));
            if (index < 0) throw new Error("Record not found");
            return submissions.splice(index, 1)[0];
        },
    };
};
