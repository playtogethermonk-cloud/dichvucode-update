import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planPartialDisputeRefund } from '../src/features/marketplace/partial-policy.mjs'
import { planDeliveryBatch, planIncompleteDeliveryPayment } from '../src/features/marketplace/partial-delivery-policy.mjs'
import { marketAffiliateAward } from '../src/features/marketplace/affiliate-policy.mjs'
import { validateMarketAttachment } from '../src/features/marketplace/attachment-policy.mjs'
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8')

/** Compare meaningful source code fragments independent of formatting, keeping runtime guards mandatory. */
const hasCode = (source, fragment) => assert.ok(source.replace(/\s+/g, '').includes(fragment.replace(/\s+/g, '')), `Missing code fragment: ${fragment}`)

describe('Safe partial money settlement',()=>{
  it('splits 120,000 into buyer refund and Seller/fee with exact integers',()=>{
    assert.deepEqual(planPartialDisputeRefund(120000,30000,500),{gross:90000,refund:30000,fee:4500,net:85500,feeBps:500})
  })
  it('never over-refunds or accepts floats and negative fee',()=>{
    for(const v of [0,500,120000,150000,1.5,-1])assert.throws(()=>planPartialDisputeRefund(120000,v,500))
    assert.throws(()=>planPartialDisputeRefund(120000,30000,-5))
  })
  it('Official payouts stay under platform ownership',()=>{
    assert.deepEqual(planPartialDisputeRefund(120000,30000,500,true),{gross:90000,refund:30000,fee:0,net:90000,feeBps:0})
  })
})
describe('Manual delivery in batches',()=>{
  it('accepts 2+1+1 units but not a fifth',()=>{
    assert.deepEqual(planDeliveryBatch(4,0,2),{delivered:2,remaining:2,complete:false})
    assert.deepEqual(planDeliveryBatch(4,2,1),{delivered:3,remaining:1,complete:false})
    assert.deepEqual(planDeliveryBatch(4,3,1),{delivered:4,remaining:0,complete:true})
    assert.throws(()=>planDeliveryBatch(4,3,2))
  })
  it('reconciles 1/4 units without charging the undelivered 3/4',()=>{
    assert.deepEqual(planIncompleteDeliveryPayment(4,1,100000),{charged:25000,released:75000})
    assert.throws(()=>planIncompleteDeliveryPayment(4,4,100000))
    assert.throws(()=>planIncompleteDeliveryPayment(3,1,100001))
  })
  it('cancellation and timeout cannot release all funds when partial delivery exists',()=>{
    const seller=read('src/trpc/routers/marketplace-seller-products.router.ts')
    const worker=read('src/app/api/internal/marketplace/process/route.ts')
    const buyer=read('src/trpc/routers/marketplace.router.ts')
    assert.match(seller,/deliverPart: protectedProcedure/)
    assert.match(worker,/partialOverdue/)
    hasCode(worker,'deliveredQuantity: { $in: [0, null]')
    assert.match(buyer,/deliveredQuantity:\s*\{\s*\$in:\s*\[0, null\]/)
  })
})
describe('Private order media attachments',()=>{
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(40)]).toString('base64')
  it('requires file magic to match declared mime',()=>{
    assert.equal(validateMarketAttachment(png,'image/png').mimeType,'image/png')
    assert.throws(()=>validateMarketAttachment(png,'image/jpeg'))
    assert.throws(()=>validateMarketAttachment(Buffer.from('<script>alert(1)</script>').toString('base64'),'image/png'))
  })
  it('rejects oversized and malformed content',()=>{
    assert.throws(()=>validateMarketAttachment('%%%','image/png'))
    assert.throws(()=>validateMarketAttachment(Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(600*1024)]).toString('base64'),'image/png'))
  })
  it('requires order participant and no public upload path',()=>{
    const router=read('src/trpc/routers/marketplace-extensions.router.ts')
    assert.match(router,/attachment: protectedProcedure/)
    assert.match(router,/requireOrderParticipant\(input.orderId, myId\(ctx\)\)/)
    assert.match(router,/encryptedBase64: encryptValue/)
    assert.match(router,/requireExtraEnabled\("chatAttachments"\)/)
  })
})
describe('Fee-funded affiliate without Seller loss',()=>{
  it('rewards at most 30% of collected fee, not order gross',()=>{
    assert.equal(marketAffiliateAward(5000,2000,'ref','buyer','seller'),1000)
    assert.equal(marketAffiliateAward(0,2000,'ref','buyer','seller'),0)
    assert.equal(marketAffiliateAward(5000,2000,'buyer','buyer','seller'),0)
    assert.equal(marketAffiliateAward(5000,2000,'seller','buyer','seller'),0)
    assert.throws(()=>marketAffiliateAward(5000,5000,'ref','buyer','seller'))
  })
  it('credits within same seller settlement transaction',()=>{
    const finance=read('src/features/marketplace/finance.ts')
    assert.match(finance,/MarketAffiliateCredit\.create\(/)
    assert.match(finance,/refTotalMoney: payout/)
    assert.match(finance,/affiliateJournal/)
    assert.match(finance,/session/)
  })
})
describe('Live catalog, not demo discounts',()=>{
  it('only uses active persisted sale window and actual price',()=>{
    const market=read('src/trpc/routers/marketplace.router.ts')
    assert.match(market,/input\.flashOnly/)
    assert.match(market,/filter\.saleStartsAt = \{ \$lte: now \}/)
    assert.match(market,/\$lt: \["\$salePrice", "\$price"\]/)
    assert.match(read('src/trpc/routers/marketplace-bundles.router.ts'),/checkoutMarketCart\(/)
  })
})
