"use client"
export type MarketCartItem = { productId: string; slug: string; name: string; unitPrice: number; quantity: number; shop: string; deliveryMode: string }
const key = "vnhost-market-cart-v1"
export function readMarketCart(): MarketCartItem[] {
  if (typeof window === "undefined") return []
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]")
    return Array.isArray(value) ? value.filter((v: any) => typeof v.productId === "string" && Number.isInteger(v.quantity)).slice(0,10) : []
  } catch { return [] }
}
export function writeMarketCart(items: MarketCartItem[]) {
  if (typeof window === "undefined") return
  localStorage.setItem(key, JSON.stringify(items.slice(0,10)))
  window.dispatchEvent(new Event("market-cart-update"))
}
export function maxMarketCartQuantity(mode: string) { return mode === "MANUAL" ? 500 : mode === "INSTANT_STOCK" ? 50 : 20 }
export function addMarketCart(item: MarketCartItem) {
  const list=readMarketCart(),prev=list.find(p=>p.productId===item.productId)
  if(prev)prev.quantity=Math.min(maxMarketCartQuantity(item.deliveryMode),prev.quantity+item.quantity)
  else { if(list.length>=10)throw new Error("Giỏ hàng tối đa 10 sản phẩm khác nhau");list.push({...item,quantity:Math.min(maxMarketCartQuantity(item.deliveryMode),item.quantity)}) }
  writeMarketCart(list)
}
