# Declaration-check policy amendment

## Decision

Independent reviewer `genu-capture-p6` and parent self-review **conditionally approve** changing only `skipLibCheck` to `true`. This is a compiler-policy amendment, not approval of the unfinished implementation. The user delegated decisions with verifiable milestone reviews.

Strict checking and `noEmit` remain enabled for every project source/test/fixture. TypeScript still reads imported declarations and checks calls against their signatures. The flag skips validation of **all declaration files**, not only the problematic vendor; universal declaration soundness is not claimed. No project declaration shim is introduced.

## Evidence

- Frozen `.test-output/typescript-bun-migration-BWviLYcl/compiler-blocker.json`: TypeScript6.0.3 reported260 unfinished project diagnostics and exactly one vendor TS2307 at `@google/genai/dist/genai.d.ts:1`. These counts identify the frozen checkpoint, not subsequent edits.
- `@google/genai@2.21.0/package.json:159–165` marks `@modelcontextprotocol/sdk@^1.25.2` as an optional peer; it is absent.
- Pi AI's barrel reaches `google-shared.d.ts:4`. The missing `Client` appears in experimental `mcpToTool` at `genai.d.ts:10660`, not the common Models/provider/transcript/Context contracts used by this application. The frozen Host selects native OpenAI Completions, and no frozen project file references this Google MCP helper.
- The runtime helper at `@google/genai/dist/node/index.mjs:14234–14349` receives supplied clients and checks `listTools`; the reviewer found no runtime SDK import in the package's JavaScript variants and no relevant new `any` propagation into the selected Genu Interfaces. This is scoped evidence, not a universal safety proof.
- [Official TypeScript documentation](https://www.typescriptlang.org/tsconfig/#skipLibCheck) warns about reduced declaration accuracy. Pinned compiler `_tsc.js:18895–18896,123715–123720` confirms the declaration-only diagnostic gate. Cached official documentation and pinned files were used because the review session's Context7 tools were unavailable.

## Alternatives and rationale

Adding the peer activates additional optional-peer edges in the preserved104-package/236-edge runtime graph. Shims would invent unchecked types; vendor patches/upgrades introduce maintenance or compatibility changes outside the verified need. Validating every third-party declaration was an additional policy introduced by this plan, not a previously verified product/security requirement. Strict project checking plus explicit evidence is the smaller justified scope.

## Conditions before accepting the migration

1. Fix every project diagnostic; retain all eight typed files and existing behavioral checks. No explicit `any`, blanket casts, ambient shims, `noCheck`, excluded tests or lowered project strictness.
2. Run the real compiler and record file coverage. Valid calls must pass; an invalid call against a genuine native API must fail with the expected argument error. Keep the planned Genu-facing negative control too.
3. Preserve the runtime graph and verify both primary and isolated clean-install checks.
4. Run diagnostic-only `--skipLibCheck false` on the final snapshot. It must expose exactly the known vendor import error and zero project diagnostics; any additional issue requires review, not concealment.
5. Document this limitation in verification/README and obtain independent review of the final implementation. No final compiler/test success was established by this policy review.
