import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { validateMarketAttachment } from '../src/features/marketplace/attachment-policy.mjs'
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(40)])
const jpeg = Buffer.from('ffd8ffe000104a464946000000000000ffd9','hex')
const webp = Buffer.from('5249464610000000574542505650382000000000','hex')

describe('V4.5 media policy – image attachments only', () => {
  it('accepts only supported image signatures with matching content types', () => {
    for (const [mime, bytes] of [['image/png',png],['image/jpeg',jpeg],['image/webp',webp]]) {
      const result=validateMarketAttachment(bytes.toString('base64'),mime)
      assert.equal(result.mimeType,mime)
      assert.equal(result.bytes,bytes.length)
      assert.match(result.hash,/^[a-f0-9]{64}$/)
    }
  })
  it('rejects video bytes, GIF/SVG/PDF and spoofed mime', () => {
    for (const [body,mime] of [
      ['00000018667479706d703432','video/mp4'],
      ['1a45dfa3aabbcc','video/webm'],
      ['474946383961','image/gif'],
      ['3c7376673e','image/svg+xml'],
      ['255044462d','application/pdf'],
    ]) assert.throws(()=>validateMarketAttachment(Buffer.from(body,'hex').toString('base64'),mime))
    assert.throws(()=>validateMarketAttachment(png.toString('base64'),'video/mp4'))
    assert.throws(()=>validateMarketAttachment(png.toString('base64'),'image/jpeg'))
  })
  it('rejects oversize, empty, malformed, noncanonical and mismatched content', () => {
    assert.throws(()=>validateMarketAttachment('','image/png'))
    assert.throws(()=>validateMarketAttachment('%%%','image/png'))
    assert.throws(()=>validateMarketAttachment(png.toString('base64')+'!','image/png'))
    assert.throws(()=>validateMarketAttachment(Buffer.concat([png,Buffer.alloc(512*1024)]).toString('base64'),'image/png'))
  })
  it('prevents posting new video links from API or order chat', () => {
    const api=read('src/trpc/routers/marketplace-extensions.router.ts')
    const chat=read('src/components/marketplace/order-chat.tsx')
    assert.doesNotMatch(api,/sendDriveVideoLink|normalizeMarketDriveVideoUrl/)
    assert.doesNotMatch(chat,/sendDriveVideoLink|drive-video-|SafeDriveLink|<video\b/)
    assert.match(chat,/Tin nhắn liên kết video cũ/)
    assert.equal(existsSync(new URL('../src/features/marketplace/drive-video-policy.mjs',import.meta.url)),false)
  })
  it('restricts stored images to three MIME types, scans and encrypts before storing', () => {
    const api=read('src/trpc/routers/marketplace-extensions.router.ts')
    const model=read('src/features/marketplace/extension-models.ts')
    assert.match(model,/mimeType: \{ type: String, enum: \["image\/png", "image\/jpeg", "image\/webp"\]/)
    assert.match(api,/validateMarketAttachment\(input.base64, input.mimeType\)/)
    assert.match(api,/await scanMarketOrderImage\(Buffer.from\(input.base64, "base64"\)\)/)
    assert.match(api,/encryptedBase64: encryptValue\(input.base64\)/)
    assert.match(api,/requireExtraEnabled\("chatAttachments"\)/)
  })
  it('evidence references image only, respects sender and order access, and previews privately', () => {
    const api=read('src/trpc/routers/marketplace-safety.router.ts')
    const view=read('src/components/marketplace/trust-evidence-panel.tsx')
    assert.match(api,/mimeType: \{ \$in: \['image\/png','image\/jpeg','image\/webp'\] \}/)
    assert.match(api,/senderId: ctx.user._id/)
    assert.match(api,/requireOrderParticipant\(input.orderId, String\(ctx.user._id\)\)/)
    assert.match(view,/accept="image\/png,image\/jpeg,image\/webp"/)
    assert.match(view,/max-h-64 max-w-full/)
    assert.match(view,/enabled: visible/)
    assert.match(view,/trpc.marketplaceExtensions.attachment.queryOptions\(\{ orderId, attachmentId \}\)/)
    assert.doesNotMatch(view,/video\/mp4|video\/webm|<video\b/)
  })
  it('reputation uses all audited adjustments instead of silently truncating after 200 events', () => {
    const trust=read('src/features/marketplace/trust-safety.ts')
    assert.match(trust,/MarketReputationAdjustment.aggregate/)
    assert.match(trust,/delta: \{ \$sum: '\$delta' \}/)
    assert.match(trust,/const manualDelta = adjustmentTotals\[0\]\?\.delta \|\| 0/)
    assert.doesNotMatch(trust,/adjustments\.reduce\(/)
  })
  it('retains 7-day escrow and does not approve refunds automatically', () => {
    const escrow=read('src/features/marketplace/escrow-policy.mjs')
    const safety=read('src/trpc/routers/marketplace-safety.router.ts')
    assert.match(escrow,/168/)
    assert.match(safety,/proRataRefundQuote/)
    assert.doesNotMatch(safety,/creditWallet|logBalanceChange|withdrawBalance/)
  })
})
