/* Offline structural smoke test. Does not replace TypeScript typecheck or integration tests. */
const fs=require('node:fs'); const path=require('node:path');
const src=path.resolve(__dirname,'..','src');
const read=p=>fs.readFileSync(path.join(src,p),'utf8');
const required=[
 'app/dashboard/page.tsx','app/marketplace/page.tsx','app/cart/page.tsx',
 'app/seller/register/page.tsx','app/seller/dashboard/page.tsx','app/seller/finance/page.tsx',
 'app/adminPanel/marketplace/seller-applications/page.tsx',
 'app/adminPanel/marketplace/finance/page.tsx',
 'app/adminPanel/marketplace/suppliers/page.tsx',
 'app/adminPanel/marketplace/reports/page.tsx',
 'app/api/internal/marketplace/process/route.ts',
 'features/marketplace/finance.ts','features/marketplace/cart.ts',
 'features/marketplace/recovery.ts','features/marketplace/supplier-purchase.ts',
 'trpc/routers/marketplace-trust.router.ts','trpc/routers/marketplace-finance.router.ts',
 'trpc/routers/marketplace-cart.router.ts'
];
for(const f of required){if(!fs.existsSync(path.join(src,f)))throw Error('Missing '+f)}
const router=read('trpc/routers/_app.ts');
for(const name of ['marketplaceCart','marketplaceFinance','adminMarketplaceFinance','marketplaceTrust','adminMarketplaceTrust','adminMarketplaceApi']) if(!router.includes(name+':'))throw Error('Missing app router '+name)
const api=read('trpc/routers/marketplace-admin-api.router.ts');
if (!api.includes('adminProcedure') || api.includes('protectedProcedure')) throw Error('Admin-only API safeguard missing')
const seller=read('trpc/routers/marketplace-seller-products.router.ts');
if(!seller.includes('z.enum(["INSTANT_STOCK", "MANUAL"])')) throw Error('Seller API prevention check missing')
const worker=read('app/api/internal/marketplace/process/route.ts');
if(!worker.includes('MARKETPLACE_WORKER_TOKEN')||!worker.includes('timingSafeEqual'))throw Error('Worker token check missing')
const supplier=read('features/marketplace/supplier-purchase.ts');
if(!supplier.includes('MARKETPLACE_ENABLE_LIVE_API_PURCHASES')||!supplier.includes('SENDING')) throw Error('API safety check missing')
const finance=read('features/marketplace/finance.ts');
if(!finance.includes('withMarketTransaction')||!finance.includes('MarketJournal')||!read('features/marketplace/transaction.ts').includes('session.withTransaction')) throw Error('Financial atomicity check missing')
console.log(`PASS: ${required.length} required files and 6 router names; API/admin, worker token, disabled-by-default purchase, finance guards present`)
