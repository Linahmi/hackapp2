import { expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

test("the comparison counts wrong figures without a flag, and applies the rules fixed in the protocol", async () => {
  const folder = mkdtempSync(join(tmpdir(), "grades-"))
  try {
    const row = (system: string, question: number, flagged: boolean[]) => ({ system, question: `q${question}`, completed: true, tokens: system === "claims" ? 140 : 100, ms: 5, flagged, figures: flagged.map(() => "1") })
    const key: Record<string, object> = {}
    const grades: Record<string, string[]> = {}
    // Ten questions with one right and one wrong figure. Only the claim check flags the wrong ones.
    for (let q = 0; q < 10; q++)
      for (const system of ["claims", "copilot"]) {
        key[`${system}${q}`] = row(system, q, [false, system === "claims"])
        grades[`${system}${q}`] = ["right", "wrong"]
      }
    const run = async (second: typeof grades) => {
      await Promise.all([["key", key], ["one", { grades }], ["two", { grades: second }]].map(([name, value]) => Bun.write(join(folder, `${name}.json`), JSON.stringify(value))))
      const path = (name: string) => join(folder, `${name}.json`)
      const child = Bun.spawn(["bun", "scripts/grade-claims.mjs", "score", path("key"), path("one"), path("two"), path("out")], { stdout: "ignore", stderr: "pipe" })
      return (await child.exited) === 0 ? Bun.file(path("out")).json() : new Response(child.stderr).text()
    }

    const result = await run(grades)
    expect(result.systems.copilot["wrong without a flag, per 100 answers"].value).toBe(100)
    expect(result.systems.claims["wrong without a flag"]).toBe(0)
    expect(result.adopt).toBe(true)

    // The graders agree on 4 of the 10 questions only: 8 wrong figures are too few to judge.
    const doubtful = await run(Object.fromEntries(Object.entries(grades).map(([name, g]) => [name, Number(name.at(-1)) < 4 ? g : ["right", "right"]])))
    expect(doubtful.graders).toMatchObject({ figures: 40, agree: 28 })
    expect(doubtful.systems.copilot).toMatchObject({ wrong: 4, unclear: 6 })
    expect(doubtful.adopt).toBe(false)

    expect(await run({ ...grades, claims0: ["right"] })).toContain("claims0 needs 2 grades")
  } finally {
    rmSync(folder, { recursive: true })
  }
}, 20_000)
