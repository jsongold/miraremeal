import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
  ...nextVitals,
  ...nextTs,
  {
    // Screens ask the API. Types may still come from the library, because only types of answers reach a screen
    files: ["src/app/**", "src/components/**"],
    ignores: ["src/app/api/**", "src/app/auth/**", "src/app/photos/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", {
        paths: [
          "place-order", "handover", "shop-orders", "rights", "payments/ledger", "dishes", "plans", "photos", "refunds",
          "chat", "checkout", "inbox", "offers", "order-draft", "orders", "proposals", "saved", "parse-preferences",
          "db", "auth", "viewer", "operator", "second-factor", "shop", "settings", "preferences", "addresses", "inquiries", "sales", "resale", "payments/gateway",
        ].map((name) => ({
          name: `@/lib/${name}`, allowTypeImports: true, message: "Ask the API instead: read() from @/api/page, or send() from @/api/client.",
        })),
      }],
    },
  },
];

export default config;
