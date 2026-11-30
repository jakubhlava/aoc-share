export default defineNitroPlugin(() => {
    if (process.env.NEXTAUTH_URL) {
        const url = new URL(process.env.NEXTAUTH_URL);
        // Sidebase treats NEXTAUTH_URL as the full endpoint, unlike NextAuth.
        if (url.pathname === "/") {
            url.pathname = "/api/auth";
            process.env.NEXTAUTH_URL = url.href;
        }
    }
});
