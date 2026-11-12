# P5/P6 acceptance diagnosis

Historical diagnosis log. Each section applies to its recorded run, not every later section. See [current status](00-status.md) for the latest checkpoint and remaining acceptance limits.

This note diagnoses the captured pre-fix red run, not Product acceptance. Source remained frozen at `f3feda55f33a294e9cc33e23253603989d3eaeb9b5ae2cc3ce184c58841d3a00` at diagnosis entry. No application or acceptance entrypoint was imported. No network request, source/test change, install, runtime download, or Git mutation occurred.

Evidence: `.test-output/verification-only-rVXnbycp/acceptance.log`, its adjacent `summary.json`, and `.test-output/acceptance-85MgL2/evidence.jsonl`. All 11 recorded hosts ended before the corrections. The only additional store read was the existing test-owned P6 SQLite file, opened read-only with Node's built-in SQLite API.

## P5: established selector defect

`assertStages()` selects the first nonempty response for task 9. Both recovered hosts first expose five restored thinking characters. Those characters precede the new generation request and HTTP response. The assertion therefore fails despite later fresh content, persisted input 8 `done` with answer 12 attributed to task 9, and final render within 150 seconds. Restore-to-render took 80.668 seconds for SIGINT and 113.450 seconds for SIGKILL. The same input/request identity survived. Follow-ups and duplicate-final assertions never ran. P5 remains non-passing.

This exact offline command ran from the genu project. It extracts only the actual selector function, not model-facing test registration:

```sh
node --input-type=module <<'JS'
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const source=fs.readFileSync('test/acceptance.test.mjs','utf8');
const fn=source.slice(source.indexOf('function assertStages('),source.indexOf('// Fail automated prerequisites'));
const replay=vm.runInNewContext(`(${fn.trim()})`,{assert});
const trace=fs.readFileSync('.test-output/acceptance-85MgL2/evidence.jsonl','utf8').trim().split('\n').map(JSON.parse);
let failures=0;
for(const signal of ['SIGINT','SIGKILL']) {
 const rows=trace.filter(e=>e.directory?.endsWith('/P5-'+signal));
 const events=rows.slice(rows.findIndex(e=>e.stage==='prior-host-confirmed-ended')+1);
 const persisted=events.find(e=>e.stage==='persisted'&&e.status==='done');
 const answer=events.find(e=>e.stage==='view'&&e.view.completed?.entryId===persisted.answer&&!e.view.pending&&!e.view.initial).view.completed;
 const content=events.find(e=>e.stage==='view'&&e.view.response?.taskId===answer.taskId&&(e.view.response.thinking||e.view.response.text));
 const http=events.find(e=>e.stage==='http-response'&&e.taskId===answer.taskId);
 try { replay({messages:events},0,{persisted,answer}); console.log(signal,'GREEN'); }
 catch(e) {failures++;console.log(signal,'RED',e.code,`task=${answer.taskId} selected=${new Date(content.at).toISOString()} http=${new Date(http.at).toISOString()} thinkingChars=${content.view.response.thinking.length}`);}
}
process.exitCode=failures?1:0;
JS
```

Observed exit status 1:

```text
SIGINT RED ERR_ASSERTION task=9 selected=2026-11-07T14:38:42.973Z http=2026-11-07T14:38:43.067Z thinkingChars=5
SIGKILL RED ERR_ASSERTION task=9 selected=2026-11-07T14:40:04.979Z http=2026-11-07T14:40:05.066Z thinkingChars=5
```

Smallest proposed correction is test-only. Keep the same host lifetime, selected task, unique serial request interval, ordering, persisted identities, and budgets. Exclude initial snapshots. Compare post-HTTP readable content against the last same-task state at/before HTTP, including the restored baseline. Require new readable growth beyond that baseline, not a later timestamp on unchanged restored content. Lock this down offline with restored-only/repeated-restored negative cases and the two captured recoveries. If snapshot provenance remains ambiguous, do not count it as fresh: observe the first actual readable delta in the existing test-owned `streamSimple` wrapper and correlate its content to the view. This needs no production hook or framework. No proposed selector change was implemented or green-verified here.

## P6: input intact, no native execution

The saved user entry 7 exactly equals the full 241-character P6 prompt in the test. Its semicolons and quoted bash command survived. Terminal uses stdin/readline and passes the trimmed line to submit, not shell evaluation. This rules out local shell splitting, added quotation, and prompt truncation before durable admission. It does not prove historical wire bytes.

Saved system entry 10 contains `toolsAdded` definitions for read/write/edit/bash. Assistant entry 11 contains thinking and ordinary text, `write marker.txt with alpha followed by a newline`, with `stopReason` and `rawStopReason` both `stop`. There are no normalized tool calls, tool tasks/results, or marker file. A successful input receipt alone does not prove tool execution.

The fixture configures Completions with alias `qwen3.5-0.8b-bf16`, provider `llama`, `reasoning: false`, context 16384, and maxTokens 2048. The saved assistant `model` retains that configured alias. Its `responseModel` is `yuxinlu1/gemma-4-12B-coder-fable5-composer2.5-v1-GGUF`, the server-reported response identifier. This difference is a clue, not proof of wrong routing or model incapability. Server aliases can differ.

Native source shows separate request-tool conversion and response normalization. `buildParams()` converts transcript declarations into API `tools`. Normalization reads streamed `delta.tool_calls`; ordinary `delta.content` remains text. Neither source inspection nor the saved normalized answer proves which fields the historical server emitted.

## Guarded offline conversion replay

The following exact command ran once in an isolated subprocess with an empty environment and an 18-second kill timeout. Network tripwires were installed before SDK import/client construction. Explicit dummy auth was never sent. `onPayload` threw before HTTP.

Inputs were the actual saved models from P6 entries 7 and 10, including their complete historical `toolsAdded` definitions. No replacement tool schemas were invented. Model fields were reconstructed from the already-read real fixture configuration. The localhost URL is its baseline, not proof of the historical effective environment override. Default native compatibility conversion therefore describes this reconstruction only.

Layers exercised: native Completions `streamSimple` → `buildBaseOptions` → `stream` → transcript normalization/client construction → `buildParams`/message and tool conversion → `onPayload` abort. Models/auth-provider dispatch, Harness context construction, HTTP serialization/transmission, server behavior, response normalization, and tool execution were not replayed.

```sh
node --input-type=module <<'JS'
import { spawnSync } from 'node:child_process';
const child = spawnSync(process.execPath, ['--input-type=module', '-'], {
  env: {}, timeout: 18000, killSignal: 'SIGKILL', encoding: 'utf8',
  input: String.raw`
import net from 'node:net'; import tls from 'node:tls';
import http from 'node:http'; import https from 'node:https';
import dgram from 'node:dgram'; import dns from 'node:dns';
let networkAttempts = 0, captureHits = 0;
const blocked = () => { networkAttempts++; throw new Error('OFFLINE_NETWORK_BLOCKED'); };
globalThis.fetch = blocked;
net.Socket.prototype.connect = blocked; net.connect = blocked; net.createConnection = blocked;
tls.connect = blocked;
for (const m of [http, https]) { m.request = blocked; m.get = blocked; }
dgram.createSocket = blocked;
for (const m of [dns, dns.promises]) for (const k of Object.keys(m)) {
  if (k === 'lookup' || k === 'lookupService' || k.startsWith('resolve') || k === 'reverse') m[k] = blocked;
}
const { syncBuiltinESMExports } = await import('node:module'); syncBuiltinESMExports();
const { DatabaseSync } = await import('node:sqlite');
const { createHash } = await import('node:crypto');
const { streamSimple } = await import('./node_modules/@earendil-works/pi-ai/dist/api/openai-completions.js');
const db = new DatabaseSync('.test-output/acceptance-85MgL2/P6/state.sqlite', { readOnly: true });
const entries = db.prepare('SELECT record FROM entries WHERE id <= 10 ORDER BY id').all().map(r => JSON.parse(r.record));
db.close();
const messages = entries.flatMap(r => r.model ?? []);
const hash = s => createHash('sha256').update(s).digest('hex');
const model = { id: 'qwen3.5-0.8b-bf16', name: 'Local Qwen', provider: 'llama', api: 'openai-completions',
  baseUrl: 'http://127.0.0.1:8080/v1', input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 2048,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } };
const stream = streamSimple(model, { messages }, { apiKey: 'offline-dummy-never-sent', fetch: blocked,
  onPayload(payload) {
    captureHits++;
    const tools = payload.tools ?? [];
    console.log(JSON.stringify({ captureHits, inputEntryIds: entries.map(e => e.id), inputRoles: messages.map(m => m.role),
      inputToolsAdded: messages.flatMap(m => (m.toolsAdded ?? []).map(t => t.name)),
      requestModel: payload.model, stream: payload.stream, hasToolChoice: 'tool_choice' in payload,
      messages: payload.messages.map(m => ({ role: m.role, contentLength: typeof m.content === 'string' ? m.content.length : null,
        contentSha256: typeof m.content === 'string' ? hash(m.content) : null })),
      tools: tools.map(t => ({ type: t.type, name: t.function?.name, schemaType: t.function?.parameters?.type,
        properties: Object.keys(t.function?.parameters?.properties ?? {}), required: t.function?.parameters?.required ?? [],
        strict: t.function?.strict })) }));
    throw new Error('OFFLINE_PAYLOAD_CAPTURE_ABORT');
  } });
const result = await stream.result();
const abortObserved = result.stopReason === 'error' && result.errorMessage === 'OFFLINE_PAYLOAD_CAPTURE_ABORT';
console.log(JSON.stringify({ captureHits, networkAttempts, abortObserved }));
if (captureHits !== 1 || networkAttempts !== 0 || !abortObserved) process.exitCode = 1;
`
});
process.stdout.write(child.stdout ?? ''); process.stderr.write(child.stderr ?? '');
console.log(JSON.stringify({ childExit: child.status, signal: child.signal, timeoutOrSpawnError: !!child.error }));
process.exitCode = child.status === 0 && !child.error ? 0 : 1;
JS
```

Observed exit status 0. The payload contained one user message, length 241, SHA-256 `6873b0b32245741b1247a4d499cfeccd87eb04b260633757a5431463bb106a1c`. The system entry supplied declarations, not a separate rendered text message. All four converted tools were function tools with object schemas:

| Tool | Properties | Required |
| --- | --- | --- |
| read | path, offset, limit | path |
| write | path, content | path, content |
| edit | path, edits | path, edits |
| bash | command, timeout | command |

The request model was the configured alias, streaming was true, and `tool_choice` was absent. This is not proof that a tool was required or that every server accepts the schemas. Capture and isolation results:

```json
{"captureHits":1,"networkAttempts":0,"abortObserved":true}
{"childExit":0,"signal":null,"timeoutOrSpawnError":false}
```

This replay shows that the saved tool declarations can reach the native API payload constructor. It does not prove what the historical request sent or how the server interpreted it. No credentials, headers, environment, or complete payload were printed.

## Remaining hypotheses and one next probe

Ranked P6 explanations remain falsifiable:

1. Server/model returned plain text despite tool exposure. Prediction: the actual outgoing payload contains intact input and four schemas, while raw response chunks contain no tool calls and finish with `stop`. This does not establish general model incapability.
2. Historical request construction or server/template handling lost tool exposure. Prediction: an actual payload lacks/changes the declarations or input, or server-side request/template evidence shows that it ignored them. The offline constructor result lowers concern about deterministic native omission for these saved declarations, but cannot rule out historical differences or server interpretation.
3. Response conversion missed tool output. Prediction: raw response chunks contain native-supported `delta.tool_calls` that fail to become normalized calls, or a different server tool representation that this adapter does not handle. Saved plain text alone is not evidence for this explanation.

One smallest next probe, only after live authorization: run one unchanged P6 turn in fresh test-owned state through the existing real fixture seams. Capture safe `onPayload` structure/hash, raw response chunk structure at the API's existing fetch/response seam, and normalized call names/counts. Record tool argument lengths/hashes rather than raw contents. Keep request/host identity serial. This separates request conversion, server response, and normalization without changing provider, model settings, tools, or production interfaces. A valid payload with plain-text response still leaves server/template versus model choice unresolved unless server-side evidence exists. Do not start another full acceptance suite to obtain this one observation.

No live probe ran here. No recovery/tool acceptance claim follows. Node 24, manual real-TTY proof, P5 follow-ups/duplicate-final checks, and post-fix real acceptance remain outstanding. The five corrected review findings were not re-reviewed in this diagnosis.

## Authorized P6 capture attempt: bootstrap failure, no live request

Independent Terminal and P5 approvals were confirmed before this attempt. The aggregate matched `4a51fe1217732a6f8bfeaf57565ab8db1ae1b12228518b0679789966ecd5f775` before and after. Source, tests, configuration, manifests, dependencies, and native libraries were not changed. Runtime was Node `v25.8.1`, not Node 24.

An ignored standalone driver was created under `.test-output/p6-capture-l4tnDECI/`. It extracts the exact existing P6 prompt and real fixture configuration without importing the acceptance entrypoint. The intended observation points are the actual serialized fetch body, the native `onProviderStreamEvent` callback before normalization, the separate SDK final-result promise, native hooks, and fresh SQLite state. It does not consume a second event iterator. The original callbacks remain called, and fetch passes the original request and response through. Error guards abort ephemeral request signals and close the owned Application without changing saved generation or retry settings. None of these live observation points was reached.

The driver syntax check and a small structural-redaction self-check passed. This was not another offline request-conversion replay. The exact attempted diagnostic command, from the genu project, was:

```sh
node --env-file-if-exists=.env .test-output/p6-capture-l4tnDECI/driver.mjs
```

The command exited 1 after 155 ms. Its owned child exited with code 1 and no signal before its first IPC event or capture record. No SQLite database was created. The child emitted 876 stderr bytes, which the parent discarded instead of saving unrestricted error text. Therefore the exception detail is unavailable. The narrow established obstacle is diagnostic-child bootstrap failure before Application opening, not a server, schema, or normalization failure. Its root cause is not established.

Counts: zero P6 input submissions, zero generation requests observed, zero HTTP requests, zero health requests, and no retry or second invocation. There are no captured outgoing schemas, raw response structures, normalized tool calls, durable tool tasks/results, or marker file. The prior P6 hypotheses remain unresolved.

The enforced limits were the existing 60-second setup, 150-second turn including setup, 170-second outer P6 deadline, and 15-second owned-process cleanup. No deadline or forced kill occurred. The child ended by itself. The final process inventory found zero matching owned hosts. No store was reopened and no server or other process was changed.

Artifacts: `driver.mjs`, `manifest.json`, `summary.json`, `parent-events.json` (empty), and `durable-projection.json` (`absent: true`) in `.test-output/p6-capture-l4tnDECI/`. The unused fresh `work/` directory is empty. The only non-ignored edit is this append. Earlier diagnosis text is preserved.

Result: non-pass, stopped after the error as required. No P6, full-slice, or manual real-TTY completion claim follows. The smallest next step is a separate decision to correct the ignored driver's bootstrap/error reporting and authorize a fresh single capture. There is no evidence for a production, model-server, or configuration change.

## User-authorized original P6 tool check: tools succeeded, exact file contents failed

The user separately requested the original tool check against the existing server. One invocation ran the unchanged acceptance test with the package script's existing Node runner, environment-file setup, and serial execution. A name filter selected only the original P6 test and the unchanged Node 24 prerequisite. The failed capture driver was not repaired or rerun. No replacement test or wire instrumentation was created.

Exact command, from the genu project:

```sh
node --env-file-if-exists=.env --test --test-concurrency=1 --test-name-pattern='^(Node 24 baseline runtime|P6-terminal-and-tools: real native read/write/edit/bash in a test-owned workspace)$' test/acceptance.test.mjs
```

The runner exited 1 after `15025.378625 ms`. Both selected tests failed for distinct reasons. `Node 24 baseline runtime` saw Node `v25.8.1`, major 25 rather than 24. It was not removed, weakened, or skipped. The existing localhost prerequisite returned HTTP 200.

P6 ran for `14788.528417 ms`. Its successful-native-tool assertions all passed, in the requested order: write, read, edit, bash. The four native tool tasks completed and saved non-error result entries:

| Tool | Assistant call entry | Native tool task | Result entry |
| --- | --- | --- | --- |
| write | 11 | 12 | 13 |
| read | 15 | 16 | 17 |
| edit | 19 | 20 | 21 |
| bash | 23 | 24 | 25 |

P6 then failed its exact file assertion at `test/acceptance.test.mjs:248`. `marker.txt` contained six bytes, `beta\n\n`, instead of five bytes, `beta\n`. Its SHA-256 is `1f8c2528d959530b3cb39e12f11c69fcdbb827c4f7fa585ae9788bcb5e339c10`. The saved normalized write call already contained seven content characters with two trailing newlines. This is actual saved-call/file evidence, not a wire-capture or historical-cause claim.

The final `TOOL_OK` assertion was not reached because the file assertion threw first. Existing harness evidence independently shows a seven-character final answer containing `TOOL_OK`. Input receipt 8 settled `done` against answer entry 27, generation task 26. Exactly one input was submitted. Five serial generation requests and five matching HTTP 200 responses were recorded, including native tool continuations. The original runner also made its single `/models` prerequisite request. No second test invocation or input resubmission occurred.

The original limits stayed unchanged: 150 seconds for the turn including readiness, 170 seconds for P6, 5 seconds for the prerequisite fetch, and 15 seconds for owned-process cleanup. No deadline failure occurred. Owned host 10435 exited 0 without a signal, eight milliseconds after the recorded final render. The original after-hook cleaned it up after the assertion failure. The final inventory found no matching owned hosts. No external termination, server restart, or configuration change occurred.

Run artifacts are `.test-output/p6-original-RJ9Se1Cu/`: `exact-command.txt`, `stdout.log`, `stderr.log`, extracted `child-stdout.log` and `child-stderr.log`, `run-metadata.txt`, `exit-code.txt`, before/after snapshots and aggregates, `harness-summary.json`, `durable-summary.json`, and `summary.json`. Runner and child stderr are retained. Original evidence remains `.test-output/acceptance-C9KXEl/evidence.jsonl`; native SQLite and marker remain in its `P6/` directory. The `original-harness` symlink in the run artifacts points to that original directory. SQLite was inspected read-only after the owned host exited.

Before and after aggregates both equal `4a51fe1217732a6f8bfeaf57565ab8db1ae1b12228518b0679789966ecd5f775`. Source, tests, fixtures, configuration, and dependencies were not changed. No Git mutation occurred. This appendix is the only non-ignored edit for this invocation. P6 remains non-passing because of the extra newline. Native tool execution is established for this run, but Node 24, manual real-TTY, and full-slice acceptance are not established. Work stopped after this single original test invocation.
