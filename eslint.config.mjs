import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
  ...nextVitals,
  ...nextTs,
  {
    // Screens ask the API. What has moved there is listed here, so that no screen goes around it again
    files: ["src/app/**", "src/components/**"],
    ignores: ["src/app/api/**"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: ["place-order", "handover", "shop-orders", "rights", "payments/ledger"].map((name) => ({
          name: `@/lib/${name}`, message: "Ask the API instead: read() from @/api/page, or send() from @/api/client.",
        })),
      }],
    },
  },
  {
    // Types may still come from the library, because only types of answers reach a screen
    files: ["src/app/**", "src/components/**"],
    ignores: ["src/app/api/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", {
        paths: ["chat", "checkout", "inbox", "offers", "order-draft", "orders", "proposals", "saved", "parse-preferences"].map((name) => ({
          name: `@/lib/${name}`, allowTypeImports: true, message: "Ask the API instead: read() from @/api/page, or useAsk() from @/api/use-ask.",
        })),
      }],
    },
  },
];

export default config;
