import tailwind from "@tailwindcss/vite";

export default {
  plugins: [tailwind()],
  server: {
    watch: { ignored: ["**/.slideit/**", "**/.verify/**"] },
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.slideit/**",
        "**/.verify/**",
        "**/server/**",
      ],
    },
  },
};
