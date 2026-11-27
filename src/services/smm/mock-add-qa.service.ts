/**
 * Staging-only bridge between a SYNTHETIC SMMv2 add response and the existing
 * atomic dispatch QA ledger. No network, no supplier credentials, no HTTP route.
 * Do not import this from a customer/admin/API/cron path.
 */
import { smmMockAddClassification, type SmmMockAddScenario } from "@/lib/smm/upstream-add-protocol"
import { assertDispatchQaGate, qaSimulateSmmDispatchResult } from "./dispatch-qa.service"

export async function qaApplySyntheticSmmAddReply(input: {
  userId: string
  orderId: string
  attemptToken: string
  scenario: SmmMockAddScenario
  workerClaimToken?: string
}) {
  // Assert the isolated MongoDB/feature-flag boundary BEFORE interpreting a reply.
  await assertDispatchQaGate()
  const parsed = smmMockAddClassification(input.scenario)
  // The QA dispatcher stores no actual upstreamOrderId, by design; a synthetic
  // ACCEPTED response must never masquerade as evidence of real delivery.
  const result = await qaSimulateSmmDispatchResult({
    userId: input.userId, orderId: input.orderId, attemptToken: input.attemptToken,
    outcome: parsed.outcome, workerClaimToken: input.workerClaimToken,
  })
  return { ...result, simulated: true as const, providerCallMade: false as const,
    classification: parsed.outcome, mayRetry: false as const }
}
