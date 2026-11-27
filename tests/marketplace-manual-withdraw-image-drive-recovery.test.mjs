import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validateMarketAttachment } from '../src/features/marketplace/attachment-policy.mjs'
import { planPostSettlementRecovery, planRecoveryCollection } from '../src/features/marketplace/post-settlement-policy.mjs'
const read = name => readFileSync(new URL('../'+name, import.meta.url), 'utf8')

describe('V4.5 evidence accepts image only and no video link API', () => {
  it('accepts PNG/JPEG/WebP signatures and rejects video MIME or bytes', () => {
    const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(32)]).toString('base64')
    const mp4=Buffer.from('00000018667479706d70343200000000','hex').toString('base64')
    const webm=Buffer.from('1a45dfa3ffbbaa','hex').toString('base64')
    assert.equal(validateMarketAttachment(png,'image/png').mimeType,'image/png')
    assert.throws(()=>validateMarketAttachment(mp4,'video/mp4'))
    assert.throws(()=>validateMarketAttachment(webm,'video/webm'))
    assert.throws(()=>validateMarketAttachment(png,'video/mp4'))
  })
  it('has no video upload or video-link posting in UI and API; preserves old messages', () => {
    const router=read('src/trpc/routers/marketplace-extensions.router.ts')
    const evidence=read('src/trpc/routers/marketplace-safety.router.ts')
    const model=read('src/features/marketplace/extension-models.ts')
    const policy=read('src/features/marketplace/attachment-policy.mjs')
    const view=read('src/components/marketplace/order-chat.tsx')
    const panel=read('src/components/marketplace/trust-evidence-panel.tsx')
    assert.doesNotMatch(router,/sendDriveVideoLink|normalizeMarketDriveVideoUrl/)
    assert.doesNotMatch(view,/sendDriveVideoLink|SafeDriveLink|drive-video-|<video\b/)
    assert.doesNotMatch(panel,/accept="[^"]*video\//)
    assert.match(panel,/accept="image\/png,image\/jpeg,image\/webp"/)
    assert.match(evidence,/mimeType: \{ \$in: \['image\/png','image\/jpeg','image\/webp'\] \}/)
    assert.match(model,/enum: \["image\/png", "image\/jpeg", "image\/webp"\]/)
    assert.match(router,/validateMarketAttachment\(input.base64, input.mimeType\)/)
    assert.match(router,/scanMarketOrderImage/)
    assert.match(policy,/Only PNG\/JPEG\/WebP image attachments/)
    assert.match(view,/Tin nhắn liên kết video cũ/)
  })
})

describe('Admin-only Seller manual bank withdrawals', () => {
  it('requires Admin status PROCESSING, bank reference and manually written note to mark PAID', () => {
    const finance=read('src/features/marketplace/finance.ts')
    const router=read('src/trpc/routers/marketplace-finance.router.ts')
    const worker=read('src/app/api/internal/marketplace/process/route.ts')
    assert.match(router,/decideWithdrawal: adminProcedure/)
    assert.match(finance,/w.status !== "PROCESSING"/)
    assert.match(finance,/input.reference.trim\(\).length < 6/)
    assert.match(finance,/input.note.trim\(\).length < 10/)
    assert.match(finance,/needsSecondWithdrawalApproval/)
    assert.match(finance,/bankReference = input.reference.trim\(\)/)
    assert.doesNotMatch(worker,/decideMarketWithdrawal/)
    assert.match(router,/requestWithdrawal: protectedProcedure/)
  })
})

describe('Recover debt AFTER Seller has already been settled', () => {
  it('allocates refund only from original seller net + platform fee, in VND integers', () => {
    assert.deepEqual(planPostSettlementRecovery(100000,95000,20000),{
      refundAmount:20000,sellerShare:19000,platformShare:1000,
    })
    assert.deepEqual(planPostSettlementRecovery(100000,95000,100000),{
      refundAmount:100000,sellerShare:95000,platformShare:5000,
    })
  })
  it('refuses invalid, fractional, oversized or overgross refunds', () => {
    for(const refund of [0,999,100001,1.5,5000001,-1000])
      assert.throws(()=>planPostSettlementRecovery(100000,95000,refund),/INVALID_RECOVERY_PLAN/)
    assert.throws(()=>planPostSettlementRecovery(100000,100001,1000))
    assert.throws(()=>planPostSettlementRecovery(100000,0,1000))
  })
  it('collects oldest debts from cash actually available and never lets Seller balance go negative', () => {
    assert.deepEqual(planRecoveryCollection(20000,0,8000),{collect:8000,remaining:12000,availableAfter:0,complete:false})
    assert.deepEqual(planRecoveryCollection(20000,8000,15000),{collect:12000,remaining:0,availableAfter:3000,complete:true})
    assert.throws(()=>planRecoveryCollection(10000,11000,1000))
    assert.throws(()=>planRecoveryCollection(10000,0,-1000))
  })
  it('records a unique claim and buyer refund only after funds collected, in one transaction', () => {
    const finance=read('src/features/marketplace/finance.ts')
    const claims=read('src/features/marketplace/post-settlement-recovery.ts')
    const schema=read('src/features/marketplace/recovery-models.ts')
    const tx=read('src/features/marketplace/transaction.ts')
    assert.match(schema,/orderId: \{ type: Schema.Types.ObjectId, required: true, unique: true/)
    assert.match(claims,/postSettlementClaimOpenedAt: \{ \$exists: false \}/)
    assert.match(claims,/if \(claim.collectedSeller !== claim.sellerShare/)
    assert.match(claims,/\$inc: \{ money: claim.refundAmount \}/)
    assert.match(claims,/if \(coll.complete\) await completeRecoveryClaim/)
    assert.match(finance,/recoveryDebt: -recovery.recovered/)
    assert.match(finance,/recoverFromRejectedWithdrawal/)
    assert.match(tx,/session.withTransaction/)
  })
  it('is gated by default-off Admin feature and seller debt appears in finance UI', () => {
    const flags=read('src/features/marketplace/extension-guards.ts')
    const router=read('src/trpc/routers/marketplace-finance.router.ts')
    const seller=read('src/app/seller/finance/page.tsx')
    assert.match(flags,/postSettlementRecovery: false/)
    assert.match(router,/postSettlementRefund: adminProcedure/)
    assert.match(router,/requireExtraEnabled\("postSettlementRecovery"\)/)
    assert.match(seller,/data.recoveryDebt/)
  })
})

describe('Refund recovery cancellation has no unearned Buyer wallet credit', () => {
  it('permits only Admin cancellation of pending debt, returning reserved funds and recording a journal', () => {
    const recovery=read('src/features/marketplace/post-settlement-recovery.ts')
    const router=read('src/trpc/routers/marketplace-finance.router.ts')
    const admin=read('src/app/adminPanel/marketplace/finance/page.tsx')
    assert.match(router,/cancelPostSettlementRefund: adminProcedure/)
    assert.match(recovery,/status: "PENDING_RECOVERY"/)
    assert.match(recovery,/recoveryDebt: -remaining, available: claim.collectedSeller/)
    assert.match(recovery,/eventKey: `recover:cancel:/)
    assert.match(recovery,/claim.status = "CANCELLED"/)
    assert.match(admin,/Hồ sơ đã hủy/)
  })
})
