export function completedServiceMonths(start, end){
  const from = new Date(start + "T00:00:00Z");
  const to = new Date(end + "T00:00:00Z");
  if(!Number.isFinite(+from) || !Number.isFinite(+to)) return null;
  let months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const lastDay = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0)).getUTCDate();
  if(to.getUTCDate() < Math.min(from.getUTCDate(), lastDay)) months--;
  return Math.max(0, months);
}

export function estimateStaffThr({start, holiday, end, departure, wage, paid, full}){
  const months = completedServiceMonths(start, end && end < holiday ? end : holiday);
  if(paid) return {months, amount:0};
  if(full) return {months, amount:wage, review:false};
  let review = months === null || !holiday;
  if(end && holiday && end < holiday){
    const daysBefore = (Date.parse(holiday) - Date.parse(end)) / 86400000;
    if(departure === "pkwt" || (departure === "phk" && daysBefore > 30)) return {months, amount:0};
    if(departure !== "phk") review = true;
  }
  const amount = review ? wage : months < 1 ? 0 : Math.round(wage * Math.min(12, months) / 12);
  return {months, amount, review};
}

export function thrPaymentDate(holiday){
  if(!holiday) return "";
  const date = new Date(holiday + "T00:00:00Z");
  const payrollDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 28));
  const deadline = +date - 7 * 86400000;
  return new Date(Math.min(+payrollDate, deadline)).toISOString().slice(0, 10);
}
