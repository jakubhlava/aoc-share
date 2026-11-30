# AoC Code Sharing

This repository is for website, which our group uses to share solutions of [Advent of Code](https://adventofcode.com/)
problems.

Design heavily inspired by [Advent of Code](https://adventofcode.com/) original website.

## Tech Stack

- Nuxt.js 4
- Prisma
- PostgreSQL
- TailwindCSS
- TypeScript
- Docker

## Usage

- Use Node.js 22.22.3 or newer in the 22.x line (or a supported 24.15+ / 26+ release)
- Setup your environment by `npm ci`
- Copy all .env.\*.example files to .env.\* and fill them with your data
- Replace the old `AUTH_ORIGIN` setting with `NEXTAUTH_URL`, including `/api/auth` (for example, `https://your-site.example/api/auth`). Hostname-only URLs are normalized to include `/api/auth` at server startup.
- Run `npm run dev` to start development server
- Run `npx prisma migrate dev` to initialize DB
- OR: Run `npm run build` to build production version
- And run `npx prisma migrate deploy` to initialize DB

## Contributing

Run `npm test` for auth URL, Discord callback, and authenticated UI regression checks.
After `npx prisma generate` and `npm run build`, run `npm run test:production` to
check the built server's login, session persistence, protected APIs, submissions,
and logout over HTTP and an HTTPS proxy configuration. This uses port 3199 and
isolated Discord and database fixtures; it does not contact Discord or your database.

Feel free to contribute to this project. If you have any questions, feel free to contact me.

## License

MIT


