// Makes the model readings that PROTOCOL-confidence.md needs, and continues where the last run stopped.
//   bun research/documents/confidence-readings.mjs <ad-buy-form folder> <output folder> <requests allowed now>
// Four forms are read at once, so a run can go three requests over.
// The first reading of the test part is not made here: it is the test run of PROTOCOL.md.
import { mkdirSync } from "node:fs"
import { join } from "node:path"

const [data, out, allowed] = process.argv.slice(2)
let left = Number(allowed)
if (!data || !out || !Number.isInteger(left) || left < 1) throw new Error("Usage: confidence-readings.mjs <ad-buy-form folder> <output folder> <requests allowed now>")

const split = await Bun.file(join(data, "few_shot-splits/DeepForm-unk_template-train_200-test_159-valid_100-SD_0.json")).json()
/** Places in train of the 30 forms that the prompt was tuned on. They are left out. */
const PRACTICE = new Set([6, 10, 16, 20, 25, 44, 45, 46, 48, 60, 64, 73, 87, 88, 90, 98, 105, 111, 112, 114, 130, 132, 146, 157, 161, 163, 167, 174, 181, 192])
const names = { train: split.train.filter((_, i) => !PRACTICE.has(i)), valid: split.valid, test: split.test }

mkdirSync(out, { recursive: true })
const file = (part, reading) => Bun.file(join(out, `${part}-${reading}.json`))
const state = async (part, reading) => ((await file(part, reading).exists()) ? await file(part, reading).json() : { requests: 0, documents: {} })
const missing = ({ documents }, part) => names[part].filter((name) => !documents[name]?.first).length

let open = 0
for (const [part, reading, temperature] of [["train", "first", 0], ["valid", "first", 0], ["train", "second", 1], ["valid", "second", 1], ["test", "second", 1]]) {
  const before = await state(part, reading)
  if (left > 0 && missing(before, part)) {
    const list = join(out, `${part}-names.json`)
    await Bun.write(list, JSON.stringify(names[part]))
    const run = Bun.spawn(["bun", join(import.meta.dir, "read.mjs"), join(data, "main/pdfs"), list, file(part, reading).name, "--temperature", String(temperature), "--once", "--limit", String(left)], { stdout: "pipe", stderr: "inherit" })
    const output = await new Response(run.stdout).text()
    if (await run.exited) throw new Error(`Reading ${part} failed.`)
    left -= (await state(part, reading)).requests - before.requests
    // The key has a daily limit too, and other work may have used some of it.
    if (/for today/.test(output)) left = 0
  }
  const rest = missing(await state(part, reading), part)
  open += rest
  console.log(`${part} ${reading}: ${names[part].length - rest} of ${names[part].length} read`)
}
console.log(open ? `${open} readings left. Run again after the daily limit has reset.` : "All readings are made. Switch the schedule off.")
