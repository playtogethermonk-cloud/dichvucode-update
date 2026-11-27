import { MarketProduct } from "@/features/marketplace/models"
/** Use an image of an ACTIVE variant only when the parent has no thumbnail.
 * Batch once per response rather than doing a Mongo query for each card.
 */
export async function marketImageFallback<T extends { _id: unknown; storeId: unknown; variationGroup?: string; imageUrl?: string }>(products: T[]) {
  const needs=products.filter(p=>!p.imageUrl&&p.variationGroup)
  const result=new Map<string,string>()
  if(!needs.length)return result
  const stores=[...new Set(needs.map(p=>String(p.storeId)))]
  const groups=[...new Set(needs.map(p=>p.variationGroup!))]
  const variants=await MarketProduct.find({status:"ACTIVE",storeId:{$in:stores},variationGroup:{$in:groups},imageUrl:{$exists:true,$nin:["",null]}})
    .select("_id storeId variationGroup imageUrl").sort({updatedAt:-1}).limit(1500).lean()
  const map=new Map<string,string>()
  for(const v of variants){const key=`${String(v.storeId)}:${v.variationGroup}`;if(!map.has(key)&&v.imageUrl)map.set(key,v.imageUrl)}
  for(const p of needs){const image=map.get(`${String(p.storeId)}:${p.variationGroup}`);if(image)result.set(String(p._id),image)}
  return result
}
