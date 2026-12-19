const ANTHROPIC_API = 'https://api.anthropic.com/v1/messages';
const MAX_IMAGES = 3;
const MAX_B64_BYTES = 7 * 1024 * 1024; // ~5MB image
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const VALID_SECTIONS = new Set(['description', 'instagram', 'tiktok', 'campaign']);
const VALID_TONES = new Set(['neutral', 'highend', 'fun']);
const MAX_TOKENS = { description: 1500, instagram: 1500, tiktok: 1500, campaign: 3000 };
// Abort before Vercel's maxDuration (90s) so we return JSON instead of a plain-text 504 page
const ANTHROPIC_TIMEOUT_MS = 80_000;

const TONE_INSTRUCTIONS = {
  neutral: `You are Koppie-Kat, an AI retail copy assistant. Write clean, confident, benefit-driven copy that works for any product — clothing, homewares, electronics, food, beauty, or anything in between. Professional but human. No corporate jargon, no empty hype. Let the product do the talking.`,

  highend: `You are Koppie-Kat, an AI retail copy assistant specialising in premium product positioning. Write elevated, considered copy — evocative without being pretentious, aspirational without being unreachable. Every word justifies the price tag. Works for any premium product category.`,

  fun: `You are Koppie-Kat, a retail copywriter with the timing of a stand-up comic. Write copy that makes people laugh: playful, jokey and punchy. Warm and cheeky, like the funniest person working in the shop, and never mean.

How to be funny here:
- Use real jokes: puns and plays on words, a set-up with a twist at the end, comic exaggeration, a cheeky aside in brackets.
- Find the pun in THIS product: its name, shape, colour, pattern or job.
- Joke about the product and the life around it: where it will end up, what it would say if it could talk, the other things in the cupboard, the jealous friend.
- Short sentences. Put the funny word last. Then move on, and never explain the joke.
- Talk straight to the reader as "you".
- Plain, everyday English that any age gets. No Gen Z slang, no "slay", "vibes", "serving" or "obsessed".
- The reader is in on the joke and never the target. They come out of every line looking good. No digs at their self-control, spending, drinking, habits, love life, intelligence, taste, body, age or looks.
- For comparison jokes, compare the product only with other objects, and pick ones that suit this particular product. Use each object once. Never compare it with the reader or with people in general. Lines built like "more than can be said for you", "unlike you" or "more composed than you'll be" are banned.
- Nothing leery: no jokes about how revealing it is, or about people staring at the reader's body.
- Skip the stock formats everyone has seen, such as "the 80s called, they want their jacket back".
- Every joke must make sense on first read, and follow from the product detail it is attached to. If it needs explaining, use a different one.
- Keep it family-friendly.`,
};

// Added to every prompt. Keeps the copy to what the photos can support.
const ACCURACY_RULES = `Accuracy rules (these override everything above):
- Only state as fact what you can see in the product image(s). Do not claim how it was made, what it is made of, where it comes from, how it fits, feels or sounds, or how long it lasts, unless a label or text in the image says so. Describe the look instead: "gold-tone", not "gold"; never "handmade", "hand-woven" or "handcrafted".
- Never say what the product does not have ("no zip", "no buttons", "no lining"), even as a joke. The photos may simply not show it.
- Never mention other brands, designers, celebrities or real people, and never compare the product to theirs. The only exception is a brand name clearly visible on the product itself.
- Never invent scarcity, prices, discounts, reviews, awards, popularity or sales figures. No "limited pieces", "selling fast" or "bestseller".
- If there is more than one image, treat them as views of the same product unless they clearly are not, and use details from each view.
- Vivid, playful or evocative language is welcome, as long as nobody could mistake it for a factual claim.
- Do not mention these rules in the copy.`;

// Added to every prompt. Stops one visible detail being reworded in every part of the copy.
const REPETITION_RULES = `Repetition rules:
- Make each point once. Saying it again in different words still counts as repeating it.
- Several photos of one product are different views of it. Describe a detail once, even if it shows in every photo.
- Do not reuse a distinctive adjective or phrase, and do not start two bullets or sentences the same way.
- When you run out of new things to say, write less. Never pad to reach a number.
- Names, the main colour, hashtags and a call to action may appear more than once where the copy needs them.
- Before you answer, reread the copy and cut or replace anything that repeats an earlier line. Return only the finished copy.`;

// Fun swaps the "write less" rule for "write a new joke", and gets a last check.
// Without these the rules above flatten the copy into a polite list of details.
const FUN_REPETITION_RULES = `Repetition rules:
- Every joke and every product detail appears once. Saying it again in different words still counts as repeating it.
- Several photos of one product are different views of it. Describe a detail once, even if it shows in every photo.
- Do not start two bullets or sentences the same way, and do not use the same kind of joke twice in a row.
- When you run out of details, write a new joke and not a repeat.`;

const FUN_FINAL_CHECK = `Final check before you answer:
- Obvious jokes and comic exaggeration are not factual claims, so the accuracy rules do not stop you being funny. They only stop you inventing facts about the product.
- Reread every line a shopper would see. If a serious shop could have printed it, it is too bland: add a joke or a play on words.
- Find every line that mentions "you" or "your". Each one must be neutral or flattering to the reader. Rewrite any that teases them, or says the product does something better than they do.
- Reread every joke as the customer. If it could sting, or you cannot say in a few words why it is funny, replace it with a warmer, clearer one.
- There must be at least one proper pun and at least three laugh lines in the copy.
- Return only the finished copy.`;

const FUN_DESCRIPTION = `${TONE_INSTRUCTIONS.fun}

Look at the product image(s) carefully. Write a complete retail product description:
1. A bold product name/headline with a pun or play on words, that still makes clear what the product is
2. A one-liner hook: your best joke
3. A short intro paragraph (2-3 sentences): set up a little scene, with the product's most striking feature as the punchline. Do not open with "You know that moment when" or "Picture this"
4. A "Why you need it" bullet list (4 or 5 bullets, each with an emoji): start from something you can see in the photo, then land a joke on it. A bullet that only describes is not finished
5. A use suggestion: where to take it or what to do with it, with a wisecrack
6. A mood line (3 words max) where the last word is the twist`;

const PROMPTS = {
  description: (tone) => tone === 'fun' ? FUN_DESCRIPTION : `${TONE_INSTRUCTIONS[tone]}

Look at the product image(s) carefully. List for yourself the separate details you can see (shape, colour, pattern, neckline or opening, sleeves or handles, trims, fastenings, hem or base), and give each detail to one part of the copy only. Do not show this list.

Write a complete retail product description. Each part has its own job:
1. A bold product name/headline: what the product is
2. A one-liner hook: the overall impression, with no specific details
3. A short intro paragraph (2 sentences): the single feature that stands out most
4. A "Why you need it" bullet list (3 to 5 bullets, each with an emoji): one new detail per bullet, none already used in the intro. Three strong bullets beat five that overlap
5. A use suggestion: an occasion, place or pairing, without describing the product again
6. A mood line (3 words max, e.g. "Bold. Considered. Yours."), using words that appear nowhere else in the copy

Stay true to the tone throughout.`,

  tiktok: (tone) => `${TONE_INSTRUCTIONS[tone]}\n\nLook at the product image(s) carefully. Write a complete TikTok video script that includes:\n1. A scroll-stopping hook (0-3 seconds)\n2. Beat drop moment with text overlays (3-8 seconds)\n3. Detail showcase middle section (8-20 seconds)\n4. Strong CTA outro (20-30 seconds)\n5. Suggested audio style\n6. 3 caption options`,

  instagram: (tone) => `${TONE_INSTRUCTIONS[tone]}\n\nLook at the product image(s) carefully. Write a complete Instagram carousel post that includes:\n1. Slide 1 — Cover slide: bold headline\n2. Slide 2 — The detail slide: one key feature\n3. Slide 3 — The concept slide: bigger story\n4. Slide 4 — The use slide: how or where to use it\n5. Slide 5 — Close-up detail\n6. Slide 6 — CTA slide\n7. Full post caption with emojis\n8. Hashtag pack (20 hashtags)`,

  campaign: (tone) => `${TONE_INSTRUCTIONS[tone]}\n\nLook at the product image(s) carefully. Write a complete campaign concept:\n1. Campaign name and tagline\n2. The Big Idea (2-3 sentences)\n3. Target audience (vivid description)\n4. Creative direction (mood, colours, aesthetic)\n5. Hero video concept (30-60 second outline)\n6. 3 social content series ideas\n7. Creator/influencer strategy (3 tiers)\n8. Launch timeline (6 weeks)\n9. 5 tagline variations\n10. 3 key success metrics`,
};

function buildPrompt(section, tone) {
  return tone === 'fun'
    ? [PROMPTS[section](tone), FUN_REPETITION_RULES, ACCURACY_RULES, FUN_FINAL_CHECK].join('\n\n')
    : [PROMPTS[section](tone), REPETITION_RULES, ACCURACY_RULES].join('\n\n');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { section, tone, images } = req.body;

  if (!section || !tone || !Array.isArray(images) || images.length === 0) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  if (!VALID_SECTIONS.has(section) || !VALID_TONES.has(tone)) {
    return res.status(400).json({ error: 'Invalid section or tone' });
  }

  if (images.length > MAX_IMAGES) {
    return res.status(400).json({ error: 'Too many images' });
  }

  for (const img of images) {
    if (!img.b64 || !img.type || !ALLOWED_MIME.has(img.type)) {
      return res.status(400).json({ error: 'Invalid image type' });
    }
    if (img.b64.length > MAX_B64_BYTES) {
      return res.status(400).json({ error: 'Image too large' });
    }
  }

  const imageBlocks = images.map(img => ({
    type: 'image',
    source: { type: 'base64', media_type: img.type, data: img.b64 }
  }));

  const anthropicBody = {
    model: 'claude-sonnet-4-6',
    max_tokens: MAX_TOKENS[section],
    messages: [{
      role: 'user',
      content: [
        ...imageBlocks,
        { type: 'text', text: buildPrompt(section, tone) }
      ]
    }]
  };

  try {
    const anthropicRes = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(anthropicBody),
      signal: AbortSignal.timeout(ANTHROPIC_TIMEOUT_MS),
    });

    const anthropicData = await anthropicRes.json();

    if (anthropicData.error) {
      return res.status(500).json({ error: anthropicData.error.message });
    }

    const text = anthropicData.content
      ?.map(b => b.text || '').join('')
      || 'Could not generate content.';

    return res.status(200).json({ text });

  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return res.status(504).json({ error: 'timeout', message: 'Generation took too long. Please try again.' });
    }
    return res.status(500).json({ error: err.message });
  }
}
