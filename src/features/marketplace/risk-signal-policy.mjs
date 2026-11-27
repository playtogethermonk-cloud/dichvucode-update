/** Explainable 30-day Seller risk triage. Signals trigger HUMAN review only.
 * These weights are operational heuristics, not a trust score, a verified
 * fraud finding, or an automatic ban/financial sanction.
 */
export function scoreSellerRisk({total=0,overdue=0,disputed=0,refunded=0,openReports=0,referralAnomalies=0,highVelocityBuyers=0,voucherPatternBuyers=0,adClickConcentration=0}) {
  const values=[total,overdue,disputed,refunded,openReports,referralAnomalies,highVelocityBuyers,voucherPatternBuyers,adClickConcentration]
  if(values.some(v=>!Number.isSafeInteger(v)||v<0))throw new Error("INVALID_RISK_STATS")
  const reasons=[],signals=[]
  const push=(code,points,message)=>{signals.push({code,points});reasons.push(message)}
  if(overdue>=10)push("OVERDUE_HIGH",30,"Từ 10 đơn quá hạn giao")
  else if(overdue>=3)push("OVERDUE",20,"Từ 3 đơn quá hạn giao")
  if(total>=10&&disputed>=3&&disputed/total>=.4)push("DISPUTES_HIGH",35,"Tranh chấp ≥40% trên tối thiểu 10 đơn")
  else if(total>=10&&disputed>=3&&disputed/total>=.2)push("DISPUTES",25,"Tranh chấp ≥20% trên tối thiểu 10 đơn")
  if(total>=10&&refunded>=3&&refunded/total>=.4)push("REFUNDS_HIGH",30,"Hoàn tiền ≥40% trên tối thiểu 10 đơn")
  else if(total>=10&&refunded>=3&&refunded/total>=.2)push("REFUNDS",20,"Hoàn tiền ≥20% trên tối thiểu 10 đơn")
  if(openReports>=10)push("REPORTS_HIGH",25,"Có ít nhất 10 báo cáo chưa xử lý")
  else if(openReports>=3)push("REPORTS",15,"Có ít nhất 3 báo cáo chưa xử lý")
  // Signals identify patterns for investigation, NOT findings of fraud.
  if(referralAnomalies>=3)push("REFERRAL_PATTERN",25,"Có từ 3 đơn có quan hệ giới thiệu bất thường cần đối chiếu")
  if(highVelocityBuyers>=2)push("BUYER_VELOCITY",20,"Nhiều Buyer đặt số lượng đơn lớn trong 24 giờ")
  else if(highVelocityBuyers>=1)push("BUYER_VELOCITY",10,"Có Buyer đặt trên 30 đơn trong 24 giờ")
  if(voucherPatternBuyers>=3)push("VOUCHER_PATTERN",20,"Nhiều Buyer sử dụng từ 5 voucher khác nhau trong 30 ngày")
  if(adClickConcentration>=1)push("AD_CLICK_CONCENTRATION",15,"Lượt click quảng cáo có độ tập trung bất thường, cần đối chiếu")
  const score=Math.min(100,signals.reduce((n,x)=>n+x.points,0))
  return {score,signals,reasons,severity:score>=60?"HIGH":"REVIEW"}
}
