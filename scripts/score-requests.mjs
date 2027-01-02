// Scores request reading against labelled requests. See evals/requests/README.md.
//   bun run scripts/score-requests.mjs <set.json> --check                    check the labels only
//   bun run scripts/score-requests.mjs <set.json> --out <folder>             call the model (costs a little credit), then score
//   bun run scripts/score-requests.mjs <set.json> --predictions <file>       score an earlier run again, offline
//   bun run scripts/score-requests.mjs <set.json> --replay <file> --out <folder>   run today's code on the recorded model answers, offline
//   bun run scripts/score-requests.mjs <set.json> --repeat <file>            read 15 requests of that run two more times
// Options: --mode verify|fallback (default verify), --compare <file>, --max-calls <n> (default 100, retries included).
import { AsyncLocalStorage } from "node:async_hooks"
import { createHash } from "node:crypto"
import { dirname, join } from "node:path"
import { parseArgs } from "node:util"

import { rulesReading } from "../evals/requests/rules-baseline"
import { extractProcurementRequirements, PROCUREMENT_EXTRACTION_PROMPT_VERSION, requiredProcurementFieldKeys } from "../lib/procurement-extraction"
import { buildReport, caseSchema, contains, reportMarkdown, runSchema, toReading } from "../lib/procurement-extraction-scoring"

const TODAY = "2027-01-11"
const text = { type: "string" }
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { check: { type: "boolean" }, out: text, predictions: text, replay: text, repeat: text, compare: text, mode: text, "max-calls": text },
})
const stop = (message) => {
  console.error(message)
  process.exit(1)
}
const mode = options.mode ?? "verify"
if (!["verify", "fallback"].includes(mode)) stop("--mode is verify or fallback. The fast mode calls no model unless PROCUREMENT_FAST_SLM_ENDPOINT is set.")
const readRun = async (path) => {
  const parsed = runSchema.safeParse(await Bun.file(path).json())
  return parsed.success ? parsed.data : stop(`${path} is not a predictions file: ${parsed.error.message}`)
}

const file = positionals[0] ?? "evals/requests/dev.json"
const parsed = caseSchema.array().safeParse(await Bun.file(file).json())
if (!parsed.success) stop(`${file}: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n")}`)
const cases = parsed.data
const problems = cases.flatMap((c) => {
  const keys = [...c.label.specifications, ...c.label.constraints, ...(c.label.resourceType?.split("+") ?? [])]
  const unseen = c.tags.includes("typos") ? [] : keys.filter((key) => !contains(c.text, key))
  return [...(cases.filter((o) => o.id === c.id).length > 1 ? ["id used twice"] : []), ...unseen.map((key) => `"${key}" is not in the text`)].map((p) => `${c.id}: ${p}`)
})
if (problems.length) stop(`Fix these labels first:\n${problems.join("\n")}`)
console.log(`${cases.length} requests with valid labels`)
if (options.check) process.exit(0)

const hashes = Object.fromEntries(cases.map((c) => [c.id, createHash("sha256").update(c.text).digest("hex")]))
const maxCalls = Number(options["max-calls"] ?? 100)
let totalCalls = 0
/** A free key allows 15 requests a minute. */
const GAP_MS = 4500
let nextCall = 0
let dayUsedUp = false

// The app picks the model and handles its failures itself, so the run is observed and capped at the network.
const current = new AsyncLocalStorage()
/** Answers from before request-v3 have no field for text aimed at the software. */
function withFlaggedText(body) {
  const response = JSON.parse(body)
  const part = response.candidates?.[0]?.content?.parts?.find((p) => p.text?.startsWith("{"))
  if (part) part.text = JSON.stringify({ textForSoftware: [], ...JSON.parse(part.text) })
  return JSON.stringify(response)
}
const network = globalThis.fetch
globalThis.fetch = async (url, init) => {
  const read = current.getStore()
  if (read.replay) return new Response(withFlaggedText(read.replay), { headers: { "Content-Type": "application/json" } })
  if (new URL(url).host !== "generativelanguage.googleapis.com") throw new Error(`Unexpected call to ${new URL(url).host}`)
  for (let wait = 60_000; ; wait *= 2) {
    if (dayUsedUp || totalCalls >= maxCalls) {
      read.limited = true
      throw new Error(dayUsedUp ? "The key has used up its requests for today" : `Stopped at ${maxCalls} calls`)
    }
    totalCalls++
    const pause = Math.max(0, nextCall - Date.now())
    nextCall = Date.now() + pause + GAP_MS
    read.waited += pause
    await Bun.sleep(pause)
    console.log(`call ${totalCalls}: ${read.id}`)
    read.calls++
    const response = await network(url, init)
    if (response.status === 429 && /per ?day/i.test(await response.clone().text())) dayUsedUp = true
    if (!dayUsedUp && (response.status === 429 || response.status === 503) && wait < 300_000) {
      console.log(`HTTP ${response.status}, waiting ${wait / 1000} s`)
      // Every reader waits, because each new try counts against the day's limit.
      nextCall = Math.max(nextCall, Date.now() + wait)
      continue
    }
    if (response.status === 429) read.limited = true
    const body = await response.text()
    if (response.ok) {
      const { modelVersion, usageMetadata: use = {} } = JSON.parse(body)
      read.model = modelVersion ?? new URL(url).pathname.match(/models\/([^:]+)/)[1]
      read.inputTokens += use.promptTokenCount ?? 0
      read.outputTokens += (use.candidatesTokenCount ?? 0) + (use.thoughtsTokenCount ?? 0)
      read.raw = body.replace(/"thoughtSignature": "[^"]*"/, '"thoughtSignature": ""')
    } else console.log(`${new URL(url).pathname.split("/").pop()}: HTTP ${response.status} ${body.match(/"message": "([^"]{0,150})/)?.[1] ?? ""}`)
    return new Response(body, { status: response.status, headers: response.headers })
  }
}

async function readRequest(item, readMode, replay) {
  const read = { sha256: hashes[item.id], model: null, ms: 0, calls: 0, inputTokens: 0, outputTokens: 0, reading: null, error: null, raw: null }
  const store = { ...read, id: item.id, waited: 0, replay }
  const start = performance.now()
  try {
    // The app names the fields still missing while typing, which on the first read is all of them.
    const target = readMode === "fallback" ? [...requiredProcurementFieldKeys] : []
    read.reading = toReading(await current.run(store, () => extractProcurementRequirements(item.text, target, { mode: readMode, today: TODAY })))
  } catch (error) {
    read.error = error instanceof Error ? error.message.slice(0, 300) : String(error)
    console.log(`${item.id}: could not be read, ${read.error}`)
  }
  // A limit says nothing about the reader, so the request is left out and read again by the next run.
  if (store.limited && read.error) return null
  const { model, calls, inputTokens, outputTokens, raw } = store
  return { ...read, model, calls, inputTokens, outputTokens, raw, ms: Math.round(performance.now() - start - store.waited) }
}

async function readAll(items, readMode, replay, save = () => {}) {
  delete process.env.PROCUREMENT_FAST_SLM_ENDPOINT
  if (!replay && !process.env.GOOGLE_GENERATIVE_AI_API_KEY) stop("Set GOOGLE_GENERATIVE_AI_API_KEY")
  process.env.GOOGLE_GENERATIVE_AI_API_KEY ??= "replay"
  const requests = {}
  const queue = [...items]
  await Promise.all([1, 2].map(async () => {
    for (let item; (item = queue.shift()); ) {
      // Two readers with up to three calls each: start nothing that the limit would cut off.
      if (!replay && (dayUsedUp || maxCalls - totalCalls < 6)) break
      const read = await readRequest(item, readMode, replay?.requests[item.id].raw)
      if (!read) continue
      requests[item.id] = read
      await save(requests)
    }
  }))
  return requests
}

if (options.repeat) {
  const base = await readRun(options.repeat)
  if (base.promptVersion !== PROCUREMENT_EXTRACTION_PROMPT_VERSION) stop(`That run used ${base.promptVersion}, the app now uses ${PROCUREMENT_EXTRACTION_PROMPT_VERSION}`)
  const sample = cases.filter((_, i) => i % Math.floor(cases.length / 15) === 0).slice(0, 15)
  const runs = [base.requests, await readAll(sample, base.mode), await readAll(sample, base.mode)]
  const fields = ["resourceType", "quantity", "budget", "deliveryDate", "location", "priority", "specifications", "constraints"]
  const changed = sample.flatMap((c) =>
    fields.flatMap((f) => {
      const seen = [...new Set(runs.map((r) => JSON.stringify(r[c.id].reading?.[f] ?? null)))]
      return seen.length > 1 ? [`${c.id} ${f}: ${seen.join(" / ")}`] : []
    }),
  )
  const stability = {
    promptVersion: base.promptVersion, mode: base.mode, requests: sample.map((c) => c.id), reads: 3, newCalls: totalCalls,
    identicalRequests: sample.filter((c) => !changed.some((line) => line.startsWith(`${c.id} `))).length,
    identicalFields: sample.length * fields.length - changed.length, fields: sample.length * fields.length, changed,
  }
  await Bun.write(join(dirname(options.repeat), "stability.json"), JSON.stringify(stability, null, 2))
  console.log(JSON.stringify(stability, null, 2))
  process.exit(0)
}

let run
const out = options.predictions ? dirname(options.predictions) : (options.out ?? stop("Say where to save with --out"))
if (options.predictions) run = await readRun(options.predictions)
else {
  const replay = options.replay && (await readRun(options.replay))
  // Starting again after a stop keeps what was already read and paid for.
  const saved = Bun.file(join(out, "predictions.json"))
  const kept = !replay && (await saved.exists()) ? await readRun(join(out, "predictions.json")) : null
  if (kept && (kept.promptVersion !== PROCUREMENT_EXTRACTION_PROMPT_VERSION || kept.mode !== mode)) stop(`${out} holds a run of ${kept.promptVersion}, ${kept.mode}`)
  const done = Object.fromEntries(Object.entries(kept?.requests ?? {}).filter(([id, r]) => r.raw && r.sha256 === hashes[id]))
  const promptVersion = replay ? `${replay.promptVersion} answers, ${PROCUREMENT_EXTRACTION_PROMPT_VERSION} code` : PROCUREMENT_EXTRACTION_PROMPT_VERSION
  const save = async (read) => {
    const requests = Object.fromEntries(cases.flatMap((c) => (read[c.id] ?? done[c.id] ? [[c.id, read[c.id] ?? done[c.id]]] : [])))
    run = { promptVersion, mode: replay?.mode ?? mode, today: TODAY, requests }
    await Bun.write(join(out, "predictions.json"), JSON.stringify(run, null, 1))
  }
  const requests = await readAll(cases.filter((c) => !done[c.id]), replay?.mode ?? mode, replay, save)
  // A replay measures new code on old answers, so time and tokens stay those of the recorded run.
  if (replay) for (const id in requests) requests[id] = { ...replay.requests[id], reading: requests[id].reading, error: requests[id].error }
  await save(requests)
  console.log(`${totalCalls} model calls`)
  const left = cases.filter((c) => !run.requests[c.id]).length
  if (left) stop(`${left} of ${cases.length} requests are not read yet, so nothing is scored. Run the same command again to read only those.`)
}

const report = buildReport({
  cases, hashes, run,
  rules: cases.map((c) => ({ case: c, reading: rulesReading(c.text, run.today) })),
  previous: options.compare && (await readRun(options.compare)),
})
await Bun.write(join(out, "results.json"), JSON.stringify(report, null, 1))
await Bun.write(join(out, "report.md"), reportMarkdown(report))
console.log(reportMarkdown(report))
console.log(`Saved in ${out}`)
