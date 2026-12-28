// Scores quotation extraction against labelled documents. Calls the real model, so it costs a little credit.
//   bun run scripts/score-quotations.mjs [folder]
// The folder holds pairs: name.pdf (or .png, .jpg, .webp) and name.json with the correct values (null = not stated).
import { documentFields, documentValuesSchema } from "../lib/quotation-checks"
import { extractQuotationDocument, QUOTATION_PROMPT_VERSION } from "../lib/quotation-extraction"

const folder = process.argv[2] ?? "evals/quotations/synthetic"
const files = [...new Bun.Glob("*.{pdf,png,jpg,webp}").scanSync(folder)].sort()
const score = Object.fromEntries(documentFields.map((f) => [f, { correct: 0, wrong: 0, missed: 0, invented: 0 }]))
const models = new Set()
let unread = 0

const same = (a, b) =>
  typeof a === "string" && typeof b === "string" ? a.toLowerCase().replace(/\W+/g, " ").trim() === b.toLowerCase().replace(/\W+/g, " ").trim() : a === b

await Promise.all(
  files.map(async (name) => {
    const expected = documentValuesSchema.parse(await Bun.file(`${folder}/${name.replace(/\.\w+$/, ".json")}`).json())
    const file = Bun.file(`${folder}/${name}`)
    try {
      const { values, model } = await extractQuotationDocument({ data: await file.bytes(), mediaType: file.type })
      models.add(model)
      for (const field of documentFields) {
        const [want, got] = [expected[field], values[field]]
        const outcome = same(want, got) ? "correct" : got === null ? "missed" : want === null ? "invented" : "wrong"
        score[field][outcome]++
        if (outcome !== "correct") console.log(`${name}  ${field}: ${outcome}, expected ${want}, got ${got}`)
      }
    } catch (error) {
      unread++
      console.log(`${name}  could not be read: ${error instanceof Error ? error.message : error}`)
    }
  }),
)
console.table(score)
console.log(`${files.length} documents, ${unread} unread, prompt ${QUOTATION_PROMPT_VERSION}, ${[...models].join(", ")}`)
