const topicMatchers = [
  { section: "Refunds", pattern: /\brefund|refundable|no[- ]show|incomplete work\b/i },
  { section: "Cancellations & rescheduling", pattern: /\bcancel|cancellation|reschedul|late fee\b/i },
  { section: "Pricing", pattern: /\bprice|pricing|quote|overcharg|charged above\b/i },
  { section: "Payments", pattern: /\bpayment|raast|jazzcash|easypaisa|wallet|cash on service|deducted\b/i },
  { section: "Safety", pattern: /\bsafety|safe|verified|female provider|id check\b/i },
  { section: "Support hours & escalation", pattern: /\bsupport|human|agent|urgent|escalat|24\/7\b/i },
];

function getPolicySection(markdown, sectionName) {
  const headings = [...markdown.matchAll(/^##\s+(.+?)\s*$/gm)];
  const index = headings.findIndex(([, heading]) => heading.trim().toLowerCase() === sectionName.toLowerCase());
  if (index < 0) return null;
  const heading = headings[index];
  const sectionStart = heading.index + heading[0].length;
  const sectionEnd = headings[index + 1]?.index ?? markdown.length;
  return markdown.slice(sectionStart, sectionEnd).trim();
}

function getPolicyTopic(question) {
  return topicMatchers.find(({ pattern }) => pattern.test(question))?.section || null;
}

function isUrgentSafetyQuestion(question) {
  const safetySignal = /\b(unsafe|safety|in danger|threat(?:ened|ening)?|harass|assault|violence|injur(?:y|ed)|fire|gas leak|attacked|following)\b/i.test(question);
  const urgentSignal = /\b(urgent|emergency|immediately|right now)\b/i.test(question);
  return safetySignal && (urgentSignal || /\b(unsafe|in danger|threat(?:ened|ening)?|assault|violence|fire|gas leak|attacked|following)\b/i.test(question));
}

function needsBookingVerification(question, bookingId) {
  if (bookingId) return true;
  return /\b(my|our|this|that)\s+(booking|appointment|refund|payment|service|provider)\b|\b(where(?:'s| is) my|what happened to my|am i eligible|was i charged|i (?:was charged|paid|booked|cancelled|canceled))\b|\b(?:can|could|may|should)\s+i\b.*\b(refund|booking|appointment|cancel|payment)\b/i.test(question);
}

function extractBookingId(question) {
  return question.match(/\b(?:B\d{6}|SH-\d{4}-\d{4,})\b/i)?.[0] || null;
}

export {
  extractBookingId,
  getPolicySection,
  getPolicyTopic,
  isUrgentSafetyQuestion,
  needsBookingVerification,
};
