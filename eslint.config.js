import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
        allowDefaultProject: ["*.js", "*.ts"],
      },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error", {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_"
        }
      ],
      //"@typescript-eslint/strict-boolean-expressions": ["error", {
        //allowString: false,
        //allowNumber: false,
        //allowNullableObject: true,
        //allowNullableBoolean: false,
        //allowNullableString: false,
        //allowNullableNumber: false,
        //allowAny: false,
      //}],
    },
  },
  {
    // ctrl-fx/svg is an element library built on the same public surface an
    // application would use, and that is the whole point of it: if it can be
    // written without privileged access, so can anyone else's. Reaching into
    // ./dom/elems or ./internal would quietly defeat that -- svg would work
    // while the surface it demonstrates stayed incomplete. If something here
    // needs an internal, export it from ./dom properly.
    files: ["src/svg.ts", "src/svg.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["./internal/*", "./dom/*", "./dom/elems", "./utils/*"],
              message:
                "ctrl-fx/svg may only use the public entry points -- './dom', './effects', './testing'. Reaching past them defeats the point of it.",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: ["dist/", "node_modules/", "src/oldcode/"],
  }
]);
