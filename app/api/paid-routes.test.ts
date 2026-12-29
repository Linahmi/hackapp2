import { beforeEach, expect, mock, test } from "bun:test"
import { z } from "zod"

let session: { user: { id: string } } | null = null
const spend = mock(async () => {
  throw new Error("paid call")
})
mock.module("@/lib/auth", () => ({ auth: { api: { getSession: async () => session } } }))
mock.module("@/mastra", () => ({ mastra: {} }))
mock.module("@mastra/ai-sdk", () => ({ handleChatStream: spend }))
mock.module("@/db/queries", () => ({
  AUDIT_EVENT_TYPES: {},
  createRequest: spend,
  logAuditEvent: spend,
  recordAiRun: () => {},
  updateRequestStatus: spend,
  upsertSupplier: spend,
  upsertSupplierMatches: spend,
}))

const anything = { safeParse: (data: unknown) => ({ success: true, data }) }
mock.module("@/lib/procurement-search", () => ({
  procurementSearchRequestSchema: anything,
  runProcurementSearch: spend,
}))
mock.module("@/lib/procurement-workflow", () => ({
  companyDetailsRequestSchema: anything,
  companyDetailsResponseSchema: anything,
  getProcurementCompanyDetails: spend,
}))
mock.module("@/lib/procurement-extraction", () => ({
  createEmptyProcurementExtraction: () => ({}),
  extractProcurementRequirements: spend,
  PROCUREMENT_EXTRACTION_PROMPT_VERSION: "v",
  procurementFieldSchema: z.string(),
}))
process.env.GOOGLE_GENERATIVE_AI_API_KEY = "fake"

const routes = {
  chat: (await import("./search/route")).POST,
  search: (await import("./procurement/search/route")).POST,
  extract: (await import("./procurement/extract/route")).POST,
  details: (await import("./procurement/company-details/route")).POST,
}

beforeEach(() => {
  session = null
  spend.mockClear()
})

for (const [name, POST] of Object.entries(routes)) {
  const body = name === "extract" ? { prompt: "50 laptops" } : { id: "thread", messages: [] }
  const call = () => POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }))

  test(`${name} refuses signed-out calls before spending credit`, async () => {
    expect((await call()).status).toBe(401)
    expect(spend).not.toHaveBeenCalled()
  })

  test(`${name} still runs for a signed-in user`, async () => {
    session = { user: { id: "user" } }
    await call().catch(() => {})
    expect(spend).toHaveBeenCalled()
  })
}
