import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { promotionPrice, isLivePromotion } from '../src/features/marketplace/promotion-policy.mjs'
import { planFlashPurchase } from '../src/features/marketplace/flash-campaign-policy.mjs'
import { scoreSellerRisk } from '../src/features/marketplace/risk-signal-policy.mjs'
import { discountVoucherUnit } from '../src/features/marketplace/voucher-policy.mjs'
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8')
const now=Date.parse('2026-11-17T10:00:00Z')
const sample={status:'ACTIVE',startsAt:new Date(now-1000),endsAt:new Date(now+60000),
  campaignPrice:8000,limitUnits:10,usedUnits:2,maxBudget:30000,usedBudget:6000,perBuyerLimit:2}


/** Compare meaningful source code fragments independent of formatting, keeping runtime guards mandatory. */
const hasCode = (source, fragment) => assert.ok(source.replace(/\s+/g, '').includes(fragment.replace(/\s+/g, '')), `Missing code fragment: ${fragment}`)

describe('Admin-verified promotion & Premium subscription pricing',()=>{
  it('uses exact integer VND, never floating or mismatched day prices',()=>{
    assert.equal(promotionPrice(7,15000),105000)
    assert.equal(promotionPrice(30,10000000),300000000)
    for(const x of [0,1.5,31,NaN,-1,Infinity])assert.throws(()=>promotionPrice(x,10000),/INVALID/)
    for(const x of [0,999,1.4,10000001,NaN])assert.throws(()=>promotionPrice(7,x),/INVALID/)
  })
  it('only displays sponsorship within approved active dates',()=>{
    assert.equal(isLivePromotion({status:'ACTIVE',startsAt:new Date(now-1),endsAt:new Date(now+1)},now),true)
    for(const status of ['REQUESTED','REJECTED','CANCELLED','EXPIRED'])
      assert.equal(isLivePromotion({status,startsAt:new Date(now-1),endsAt:new Date(now+1)},now),false)
    assert.equal(isLivePromotion({status:'ACTIVE',startsAt:new Date(now+1),endsAt:new Date(now+2)},now),false)
    assert.equal(isLivePromotion({status:'ACTIVE',startsAt:new Date(now-2),endsAt:new Date(now)},now),false)
  })
  it('seller cannot approve their own paid plan; only admin with checked bank reference',()=>{
    const router=read('src/trpc/routers/marketplace-promotions.router.ts')
    hasCode(router,'decide: adminProcedure')
    assert.match(router,/APPROVE_PAID/)
    assert.match(router,/adminBankReference/)
    assert.match(router,/withMarketTransaction/)
    hasCode(router,'request.adminBankReference = input.bankReference')
    hasCode(router,'status: "REQUESTED"')
    assert.doesNotMatch(router,/\$inc:\s*\{\s*money:/)
    assert.doesNotMatch(router,/autoApprove|autoPayout/)
  })
  it('bank references are unique globally even after a campaign expires',()=>{
    const schema=read('src/features/marketplace/promotion-models.ts')
    assert.match(schema,/partialFilterExpression:\{adminBankReference:\{\$type:"string"\}\}/)
    assert.doesNotMatch(schema,/partialFilterExpression:\{status:"ACTIVE",adminBankReference/)
  })
  it('seller catalog and combo limits increase only during paid Premium time',()=>{
    const access=read('src/features/marketplace/promotion-access.ts')
    const seller=read('src/trpc/routers/marketplace-seller-products.router.ts')
    const bundles=read('src/trpc/routers/marketplace-bundles.router.ts')
    assert.match(access,/type:"SELLER_PREMIUM",status:"ACTIVE"/)
    assert.match(access,/endsAt:\{\$gt:now\}/)
    assert.match(seller,/5000 : 2000/)
    assert.match(bundles,/100 : 30/)
    assert.match(seller,/myProductsPage: protectedProcedure/)
  })
  it('sponsored placement remains separate and labeled paid',()=>{
    const view=read('src/components/marketplace/sponsored-products.tsx')
    const router=read('src/trpc/routers/marketplace-promotions.router.ts')
    assert.match(view,/Sản phẩm tài trợ/)
    hasCode(router,'label: "Được tài trợ"')
    hasCode(router,'ownerType: "SELLER"')
    assert.match(router,/sellerPromotions/)
  })
})

describe('Official Flash Sale budget, quotas and checkout boundaries',()=>{
  it('allocates correct discounted unit price and campaign liability',()=>{
    assert.deepEqual(planFlashPurchase(sample,10000,2,now),{unitPrice:8000,discount:4000,total:16000})
  })
  it('does not discount outside start/end, even at exact end',()=>{
    assert.throws(()=>planFlashPurchase(sample,10000,1,now-1001),/NOT_ELIGIBLE/)
    assert.throws(()=>planFlashPurchase(sample,10000,1,now+60000),/NOT_ELIGIBLE/)
  })
  it('refuses quota limits and over-budget at server',()=>{
    assert.throws(()=>planFlashPurchase({...sample,usedUnits:10},10000,1,now),/QUOTA/)
    assert.throws(()=>planFlashPurchase({...sample,usedBudget:29000},10000,1,now),/QUOTA/)
    assert.throws(()=>planFlashPurchase(sample,10000,3,now),/QUOTA/)
  })
  it('refuses non-discounts, free/negative, fractional and invalid budgets',()=>{
    for(const campaignPrice of [0,-1,10000,10500,8999.5])
      assert.throws(()=>planFlashPurchase({...sample,campaignPrice},10000,1,now),/NOT_ELIGIBLE/)
    for(const maxBudget of [0,-4,2.5])assert.throws(()=>planFlashPurchase({...sample,maxBudget},10000,1,now),/NOT_ELIGIBLE/)
  })
  it('cannot silently stack campaign, voucher, quote and normal cart',()=>{
    const source=read('src/features/marketplace/cart.ts')
    assert.match(source,/campaignId && \(!\/\^\[0-9a-f\]\{24\}/)
    assert.match(source,/voucherInput\.trim\(\) \|\| quoteId/)
    assert.match(source,/campaignId = "", bundleId = ""/)
    assert.match(source,/cartFingerprint.*campaignId/)
    assert.match(source,/getExtraFlags\(session\)/)
  })
  it('updates quota and Buyer usage atomically with escrow/stock/checkout',()=>{
    const cart=read('src/features/marketplace/cart.ts')
    assert.match(cart,/MarketFlashCampaign\.updateOne/)
    assert.match(cart,/MarketFlashBuyerUsage\.create/)
    hasCode(cart,'usedBudget: flashPlan.discount')
    hasCode(cart,'{ session }')
    assert.match(cart,/MarketOrder\.insertMany\(orders, \{ session \}\)/)
    assert.match(cart,/withMarketTransaction/)
  })
  it('retires expired ACTIVE campaigns before activating a new one on the same official product',()=>{
    const route=read('src/trpc/routers/marketplace-flash.router.ts')
    assert.match(route,/MarketFlashCampaign\.updateMany\(\{status:"ACTIVE",endsAt:\{\$lte:new Date\(\)\}\}/)
    assert.match(route,/status:"PAUSED"/)
    assert.match(route,/overlap=await MarketFlashCampaign\.exists/)
  })
  it('only permits Admin to configure Official campaigns, never Seller Supplier API',()=>{
    const route=read('src/trpc/routers/marketplace-flash.router.ts')
    assert.match(route,/create:adminProcedure/)
    assert.match(route,/setStatus:adminProcedure/)
    assert.match(route,/ownerType:"SYSTEM"/)
    assert.match(route,/deliveryMode:\{\$in:\["MANUAL","INSTANT_STOCK"\]\}/)
    assert.match(route,/checkoutMarketCart/)
  })
})

describe('Seller-funded bundle discount: per-line price, one use per Buyer',()=>{
  it('rounds discounts by product and never creates free stock',()=>{
    assert.equal(discountVoucherUnit(9999,20),8000)
    assert.equal(discountVoucherUnit(1000,20),1000)
    assert.equal(discountVoucherUnit(1500,20),1200)
  })
  it('requires seller products, non-API, max 20% and unique redemptions',()=>{
    const model=read('src/features/marketplace/bundle-models.ts')
    const router=read('src/trpc/routers/marketplace-bundles.router.ts')
    hasCode(router,'discountPercent: z.number().int().min(0).max(20)')
    assert.match(router,/deliveryMode: \{ \$in: \["MANUAL", "INSTANT_STOCK"\] \}/)
    assert.match(model,/redemptionSchema\.index\(\{bundleId:1,buyerId:1\},\{unique:true\}\)/)
    assert.match(router,/checkoutMarketCart\(ctx\.user\._id/)
  })
  it('allocates discount on each actual order with 1-use cap in transaction',()=>{
    const source=read('src/features/marketplace/cart.ts')
    hasCode(source,'discountVoucherUnit(originalUnit, selectedBundle.discountPercent)')
    assert.match(source,/MarketBundleRedemption\.create/)
    assert.match(source,/MarketBundle\.updateOne/)
    assert.match(source,/discountTotal/)
    assert.match(source,/selectedBundle \? `; Combo: \$\{bundleId\}`/)
  })
  it('keeps legacy un-discounted bundle purchase path unchanged',()=>{
    const router=read('src/trpc/routers/marketplace-bundles.router.ts')
    hasCode(router,'(bundle.discountPercent ?? 0) > 0 ? String(bundle._id) : ""')
    hasCode(router,'b.discountPercent ?? 0')
  })
})

describe('Risk triage is explainable but never punitive',()=>{
  it('returns no warning on clean/low-sample accounts',()=>{
    assert.deepEqual(scoreSellerRisk({total:2,disputed:1,refunded:1,overdue:0,openReports:0}),
      {score:0,signals:[],reasons:[],severity:'REVIEW'})
  })
  it('prioritizes shops with multiple independent reasons',()=>{
    const r=scoreSellerRisk({total:20,disputed:8,refunded:5,overdue:10,openReports:3})
    assert.equal(r.score,100)
    assert.equal(r.severity,'HIGH')
    assert.equal(r.signals.length,4)
  })
  it('supports low-sample overdue warning without fake trust metrics',()=>{
    const r=scoreSellerRisk({total:3,overdue:3})
    assert.equal(r.score,20)
    assert.deepEqual(r.signals.map(s=>s.code),['OVERDUE'])
  })
  it('rejects impossible metrics',()=>{
    for(const n of [-1,1.1,NaN,Infinity])assert.throws(()=>scoreSellerRisk({total:n}),/INVALID/)
  })
  it('Admin alone acts on risk; Seller can explain and appeal',()=>{
    const source=read('src/trpc/routers/marketplace-risk.router.ts')
    assert.match(source,/scoreSellerRisk/)
    assert.match(source,/openCase: adminProcedure/)
    assert.match(source,/resolveCase: adminProcedure/)
    hasCode(source,'appealCase: protectedProcedure')
    assert.doesNotMatch(source,/MarketStore\.updateOne\(/)
    assert.doesNotMatch(source,/MarketSellerBalance\.updateOne/)
  })
})

describe('No change to previous Seller withdrawal & chat policies',()=>{
  it('Seller withdrawals remain manual Admin bank approval',()=>{
    const finance=read('src/trpc/routers/marketplace-finance.router.ts')
    assert.match(finance,/decideWithdrawal: adminProcedure/)
    assert.match(finance,/requestWithdrawal: protectedProcedure/)
  })
  it('Image uploads only and no video-sharing endpoint or upload',()=>{
    const attachment=read('src/features/marketplace/attachment-policy.mjs')
    const router=read('src/trpc/routers/marketplace-extensions.router.ts')
    const view=read('src/components/marketplace/order-chat.tsx')
    assert.match(attachment,/image\/(png|jpeg|webp)/)
    assert.doesNotMatch(attachment,/detected\s*=\s*'video\//)
    assert.doesNotMatch(router,/sendDriveVideoLink/)
    assert.doesNotMatch(view,/sendDriveVideoLink|drive-video-/)
  })
})
