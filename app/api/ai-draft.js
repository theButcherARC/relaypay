// RelayPay AI draft endpoint (Vercel serverless function).
// Takes plain-words payment text, asks Groq to extract the payments, and
// returns a batch draft. The AI only drafts: the user reviews and signs in
// the app, and this endpoint never moves funds and never signs anything.
// The Groq key lives only in the GROQ_API_KEY environment variable on
// Vercel, never in the repo or the browser bundle.

const MODEL = 'openai/gpt-oss-120b';
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const SYSTEM_PROMPT = [
  'You extract stablecoin payments from a plain-words instruction.',
  'Reply with ONLY a JSON object of this exact shape:',
  '{"payments":[{"address":"0x...","amount":"0","label":"..."}],"notes":["..."]}',
  'Rules:',
  '- address must be a full 0x address copied exactly from the text. Never invent or shorten an address.',
  '- amount is a plain number string in tUSD8, no commas, no currency words. Spelled-out numbers count ("twenty five" is 25).',
  '- label is the name or purpose mentioned for that payment, or an empty string.',
  '- If a payment has a name but no address, do not guess an address. Skip it and add a note naming what was unclear.',
  '- If the same address appears twice, keep both entries.',
  '- Maximum 50 payments.',
].join('\n');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    res.status(501).json({ error: 'not_configured' });
    return;
  }
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 4000) {
    res.status(400).json({ error: 'bad_text' });
    return;
  }

  let groqRes;
  try {
    groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
    });
  } catch {
    res.status(502).json({ error: 'ai_unreachable' });
    return;
  }
  if (!groqRes.ok) {
    res.status(502).json({ error: 'ai_failed', status: groqRes.status });
    return;
  }

  const data = await groqRes.json();
  const content = data?.choices?.[0]?.message?.content || '';
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    res.status(502).json({ error: 'ai_bad_reply' });
    return;
  }

  const payments = [];
  const warnings = [];
  for (const p of Array.isArray(parsed.payments) ? parsed.payments.slice(0, 50) : []) {
    const address = typeof p?.address === 'string' ? p.address.trim() : '';
    const amount = String(p?.amount ?? '').replace(/,/g, '').trim();
    const label = typeof p?.label === 'string' ? p.label.trim().slice(0, 40) : '';
    if (!ADDRESS_RE.test(address)) {
      warnings.push(`Skipped an entry with an invalid address (${address.slice(0, 12) || 'empty'}).`);
      continue;
    }
    if (!amount || Number.isNaN(Number(amount)) || Number(amount) <= 0) {
      warnings.push(`Skipped ${address.slice(0, 8)}... because its amount was unclear.`);
      continue;
    }
    payments.push({ address, amount, label });
  }
  for (const n of Array.isArray(parsed.notes) ? parsed.notes : []) {
    if (typeof n === 'string' && n.trim()) warnings.push(n.trim().slice(0, 160));
  }

  res.status(200).json({ payments, warnings, model: MODEL });
}
