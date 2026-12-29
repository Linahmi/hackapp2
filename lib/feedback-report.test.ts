import { expect, test } from "bun:test"

import { buildFeedbackReport, feedbackMarkdown, MIN_SAMPLE } from "./feedback-report"

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()
const shown = (minute: number, userId: string, keys: string[], rankerVersion = "v1") => ({
  type: "actions_shown",
  createdAt: at(minute),
  metadata: { userId, rankerVersion, shown: keys.map((key, i) => ({ key, kind: key.split(":")[0], position: i + 1, score: 50 })) },
})
const decide = (type: string, userId: string, key: string) => ({
  type,
  createdAt: at(50),
  metadata: { key, kind: key.split(":")[0], position: 9, score: 50, userId },
})

test("an action counts once per user, at the position where it was first seen", () => {
  const report = buildFeedbackReport([
    decide("action_accepted", "u1", "chase:1"),
    decide("action_dismissed", "u2", "chase:1"),
    decide("action_accepted", "u1", "old:1"),
    // Out of order on purpose: the earlier list decides the position.
    shown(5, "u1", ["review:1", "chase:1"], "v2"),
    shown(1, "u1", ["chase:1"]),
    shown(1, "u2", ["review:1", "chase:1"]),
    { type: "quotation_submitted", metadata: null },
  ])
  expect(report.total).toMatchObject({ shown: 4, accepted: 1, dismissed: 1, users: 2 })
  expect(report.kinds).toMatchObject([{ group: "chase", shown: 2, accepted: 1, dismissed: 1 }, { group: "review", shown: 2, accepted: 0 }])
  expect(report.positions).toMatchObject([{ group: "1", shown: 3, accepted: 1 }, { group: "2", shown: 1, dismissed: 1 }])
  expect(report).toMatchObject({ unmatched: 1, rankerVersions: ["v1", "v2"] })
})

test("a small group gets counts but no rate, and the report states the position bias", () => {
  const keys = (n: number) => Array.from({ length: n }, (_, i) => `chase:${i}`)
  const small = buildFeedbackReport([shown(1, "u", keys(MIN_SAMPLE - 1)), decide("action_accepted", "u", "chase:0")])
  expect(small.total).toMatchObject({ accepted: 1, rate: null, interval: null })
  expect(feedbackMarkdown(small)).toContain("too few to say (29 of 30)")
  expect(feedbackMarkdown(small)).toContain("Position bias")

  const enough = buildFeedbackReport([shown(1, "u", keys(MIN_SAMPLE)), ...keys(15).map((key) => decide("action_accepted", "u", key))])
  expect(enough.total.rate).toBe(0.5)
  expect(enough.total.interval![0]).toBeCloseTo(0.332, 2)
  expect(enough.positions.every((p) => p.rate === null)).toBe(true)
})

test("no rows give an empty report, and a malformed feedback row is refused", () => {
  expect(buildFeedbackReport([]).total).toMatchObject({ shown: 0, rate: null })
  expect(() => buildFeedbackReport([{ type: "action_accepted", createdAt: at(1), metadata: {} }])).toThrow()
})
