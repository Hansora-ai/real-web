// Content for the question-and-answer pages at /answers/<slug>/ (built by scripts/build-answer-pages.mjs).
//
// Each page answers one question the way people ask it in ChatGPT, Google or Bing: the direct answer comes
// first, then the details, then short FAQs. Keep every fact true for Hansora today (models, lengths,
// languages, prices). Prices are in Hansora credits; at the $9.99 pack (900 credits) one credit is about
// 1.1 US cents, and bigger packs are cheaper. Never claim things about other companies' products that we
// can't verify; describe what Hansora offers instead.
//
// Creem rules (CLAUDE.md): no face-swap, deepfake or NSFW wording.

export const UPDATED = '2026-12-10';

const START = (slug) => `https://hansora.co/search-models.html?utm_source=answers&utm_medium=organic&utm_campaign=${slug}`;
const CHATGPT = 'https://hansora.co/mcp-setup.html';

export const pages = [
  {
    slug: 'can-chatgpt-make-videos',
    topic: 'ChatGPT',
    question: 'Can ChatGPT make videos?',
    metaTitle: 'Can ChatGPT Make Videos? Yes — Here Is How (2026)',
    description: 'ChatGPT can make real AI videos when you add a video app like Hansora. Ask in plain words, see the price, and get Veo, Kling or Seedance videos back in the chat.',
    deck: 'Yes. Add a video app to ChatGPT, describe the video, approve the price, and the finished clip appears in your chat.',
    answer: 'Yes. ChatGPT can create real AI videos when you connect a video generation app such as Hansora. You describe the video (or attach a photo), the app shows the price, and after you confirm, the finished video from models like Google Veo 3.1, Kling 4.0 or Seedance 2.5 appears right in the conversation.',
    sections: [
      { id: 'how', h: 'How to make a video in ChatGPT', html: `
<ol>
<li>Open ChatGPT and add the <strong>Hansora AI</strong> app (Plugins → search “Hansora”), or follow the <a href="${CHATGPT}">setup guide</a>.</li>
<li>Sign in to your Hansora account when ChatGPT asks. New accounts get free credits for a first short video.</li>
<li>Ask for what you want, for example: <em>“Use Hansora to make a 10-second video of a golden retriever surfing at sunset.”</em></li>
<li>Hansora picks a fitting model and shows the price in credits. Confirm, and the video appears in the chat when it is ready.</li>
</ol>` },
      { id: 'what', h: 'What kind of videos can it make?', html: `
<ul>
<li><strong>Text to video:</strong> describe a scene and get a clip from 2 up to 45 seconds.</li>
<li><strong>Photo to video:</strong> attach a picture and bring it to life.</li>
<li><strong>Videos with speech:</strong> characters can talk in English, Chinese and, with Veo 3.1 and Gemini Omni, many other languages.</li>
<li><strong>Edits:</strong> transform a video you already have, copy motion from one video to a character, or upscale to 1080p.</li>
</ul>
<p>Hansora also makes images (Nano Banana Pro, GPT Image, Seedream), songs, sound effects and voiceovers in the same chat.</p>` },
      { id: 'native', h: 'Is this the same as ChatGPT’s own image tool?', html: `
<p>No. The video is made by Hansora and the model it selects, and it is paid with Hansora credits, separately from your ChatGPT plan. That is why you see a price before anything runs. To be sure Hansora is used, mention it in your request.</p>` },
    ],
    faq: [
      { q: 'Do I need ChatGPT Plus to make videos?', a: 'Apps are available to many ChatGPT accounts, depending on your plan and region. Hansora itself is paid per video with credits, so you do not need an extra video subscription.' },
      { q: 'How long can the videos be?', a: 'Up to 45 seconds in one video with HappyWan, and up to 30 seconds with models like Seedance 2.5, Kling 4.0, Wan 3.0 and MAGI-2. Longer videos can be made in parts.' },
      { q: 'How much does one video cost?', a: 'It depends on the model, length and quality. A 10-second 720p clip is often around 90 to 200 credits (roughly $1 to $2.20). The exact price is shown before you confirm.' },
    ],
    related: ['turn-photo-into-video-with-ai', 'how-much-does-an-ai-video-cost', 'veo-vs-kling-vs-seedance'],
  },
  {
    slug: 'turn-photo-into-video-with-ai',
    topic: 'How-to',
    question: 'How do I turn a photo into a video with AI?',
    metaTitle: 'How to Turn a Photo Into a Video With AI (Step by Step)',
    description: 'Turn any photo into a moving video with AI: upload the picture, describe the motion, choose a model like Veo 3.1, Kling or Wan 3.0, and download the clip.',
    deck: 'Upload the photo, say how it should move, and pick a model. Short clips take a minute or two.',
    answer: 'Upload your photo to an image-to-video tool, describe the motion in one sentence (for example “she turns her head and smiles, camera slowly zooms in”), choose the length, and generate. On Hansora you can do this on the website or inside ChatGPT, with models like Veo 3.1, Kling 4.0, Wan 3.0 and Seedance 2.5.',
    sections: [
      { id: 'steps', h: 'Step by step', html: `
<ol>
<li>Go to <a href="${START('turn-photo-into-video-with-ai')}">Hansora</a> (or ask the Hansora app in ChatGPT) and choose image to video.</li>
<li>Upload the photo. JPG, PNG, WebP and iPhone HEIC photos work.</li>
<li>Describe <strong>one main motion</strong>: what moves, how, and what the camera does.</li>
<li>Choose the length and quality. 5–10 seconds is best for a first try.</li>
<li>Check the price, generate, and download the MP4.</li>
</ol>` },
      { id: 'which', h: 'Which model should I choose?', html: `
<div class="table-wrap"><table><thead><tr><th>You want</th><th>Good choice</th></tr></thead><tbody>
<tr><th>Keep the exact first frame, up to 8 s</th><td>Veo 3.1 Lite (1080p)</td></tr>
<tr><th>The same person in new scenes</th><td>Gemini Omni Flash (up to 6 reference images) or Wan 3.0</td></tr>
<tr><th>Cinematic action or several shots</th><td>Kling 4.0, Seedance 2.5 or HappyWan</td></tr>
<tr><th>Longer clip, 11–30 s</th><td>Wan 3.0 (720p)</td></tr>
<tr><th>The person speaks a language other than English</th><td>Veo 3.1 or Gemini Omni</td></tr>
</tbody></table></div>` },
      { id: 'tips', h: 'Tips for better results', html: `
<ul>
<li>Use a sharp photo with the subject clearly visible.</li>
<li>Ask for small, natural motion first; big changes are harder.</li>
<li>Say what must <strong>not</strong> change, like “keep the face and outfit the same”.</li>
<li>Only use photos you have the right to use, and do not animate real people without their permission.</li>
</ul>` },
    ],
    faq: [
      { q: 'Can I turn a photo into a video for free?', a: 'New Hansora accounts get free credits for a first short video. After that you pay per video with credits, no subscription needed.' },
      { q: 'Can the person in the photo talk?', a: 'Yes. Write what they should say. English and Chinese work with most models; for other languages use Veo 3.1 or Gemini Omni.' },
      { q: 'Can I do it inside ChatGPT?', a: 'Yes. Attach the photo in a chat with the Hansora app and ask for a video. You will see the price before it runs.' },
    ],
    related: ['ai-video-that-speaks-any-language', 'can-chatgpt-make-videos', 'make-a-character-copy-moves-from-a-video'],
  },
  {
    slug: 'ai-video-generator-without-subscription',
    topic: 'Costs',
    question: 'Is there an AI video generator without a subscription?',
    metaTitle: 'AI Video Generator Without a Subscription (Pay Per Video)',
    description: 'Yes: Hansora lets you make AI videos with Veo, Kling and Seedance using credit packs instead of a monthly plan. Pay only for the videos you make.',
    deck: 'Yes. Buy credits once, use them on any model, and see the price of each video before it runs.',
    answer: 'Yes. Hansora works on pay-as-you-go credit packs, so you can make AI videos with models like Veo 3.1, Kling 4.0, Seedance 2.5 and Wan 3.0 without a monthly subscription. Packs start at $9.99, every video shows its price before you confirm, and subscriptions are optional if you create a lot.',
    sections: [
      { id: 'how', h: 'How pay-per-video works', html: `
<ul>
<li>You buy a credit pack once ($9.99, $19.99, $49.99 or $99.99; bigger packs give more credits per dollar).</li>
<li>Each video costs credits based on model, length and resolution.</li>
<li>The price is shown first. Nothing is charged until you confirm, and failed generations are not charged.</li>
</ul>` },
      { id: 'when', h: 'When is a subscription better?', html: `
<p>If you make videos every day, a monthly plan can be cheaper per credit. If you create now and then, or want to test several models first, credit packs avoid paying for months you don’t use. See <a href="https://hansora.co/pricing.html">current pricing</a>.</p>` },
      { id: 'models', h: 'One account, many models', html: `
<p>Instead of separate subscriptions for each video model, one Hansora balance works on all of them: Google Veo 3.1, Kling 4.0, Seedance 2.5, HappyWan, Wan 3.0, MAGI-2, Grok Video and more, plus image, music and voice tools.</p>` },
    ],
    faq: [
      { q: 'Do credits expire?', a: 'Check the current terms on the pricing page before buying; they list how purchased credits work.' },
      { q: 'Is there a free trial?', a: 'New accounts get free credits for a first short video, so you can test before paying.' },
      { q: 'Can I use it from ChatGPT?', a: 'Yes. The Hansora app in ChatGPT uses the same credit balance.' },
    ],
    related: ['how-much-does-an-ai-video-cost', 'veo-vs-kling-vs-seedance', 'can-chatgpt-make-videos'],
  },
  {
    slug: 'longest-ai-video-generator',
    topic: 'Models',
    question: 'Which AI video generator makes the longest videos?',
    metaTitle: 'Longest AI Video Generator: 45-Second Videos in One Go',
    description: 'Most AI video models stop at 5–15 seconds. HappyWan on Hansora makes up to 45 seconds in one video; Seedance 2.5, Kling 4.0, Wan 3.0 and MAGI-2 go up to 30.',
    deck: 'Most models stop at 5–15 seconds. A few go much further.',
    answer: 'On Hansora, HappyWan makes the longest single AI videos: up to 45 seconds in one generation, at 480p, 720p or 1080p. Seedance 2.5, Kling 4.0, Wan 3.0, MAGI-2 and Grok Video go up to 30 seconds. For anything longer, generate it in parts and join them.',
    sections: [
      { id: 'table', h: 'Maximum length by model', html: `
<div class="table-wrap"><table><thead><tr><th>Model</th><th>Max length in one video</th><th>Resolutions</th></tr></thead><tbody>
<tr><th>HappyWan</th><td>45 s</td><td>480p, 720p, 1080p</td></tr>
<tr><th>Seedance 2.5</th><td>30 s</td><td>480p, 720p, 1080p</td></tr>
<tr><th>Kling 4.0</th><td>30 s</td><td>720p, 1080p</td></tr>
<tr><th>Wan 3.0</th><td>30 s</td><td>480p, 720p, 1080p</td></tr>
<tr><th>MAGI-2</th><td>30 s</td><td>1080p</td></tr>
<tr><th>Grok Video</th><td>30 s</td><td>720p, 1080p</td></tr>
<tr><th>Kling 4.0 Flash</th><td>20 s</td><td>720p</td></tr>
<tr><th>Gemini Omni Flash, Kling 3.0, Seedance 2.0</th><td>15 s</td><td>up to 4K</td></tr>
<tr><th>Veo 3.1</th><td>8 s</td><td>1080p, 4K</td></tr>
</tbody></table></div>` },
      { id: 'cost', h: 'What does a 45-second video cost?', html: `
<p>HappyWan costs 61 / 122 / 243 credits per 10 seconds at 480p / 720p / 1080p. A full 45-second video at 720p is 547 credits, about $6 at the $9.99 pack rate. The exact price is shown before you start.</p>` },
      { id: 'longer', h: 'Need a minute or more?', html: `
<p>Write the story as scenes, generate each scene (up to 45 s each), and join them in any editor. Keep the same characters by reusing the same reference image in every part.</p>` },
    ],
    faq: [
      { q: 'Why are most AI videos so short?', a: 'Longer clips need much more computing and are harder to keep consistent, so many models cap at 5–15 seconds.' },
      { q: 'Can a long video have speech?', a: 'Long-video models handle English and Chinese speech best. For other languages, split the speech into parts of up to 10 seconds with Veo 3.1 or Gemini Omni.' },
    ],
    related: ['veo-vs-kling-vs-seedance', 'how-much-does-an-ai-video-cost', 'ai-video-that-speaks-any-language'],
  },
  {
    slug: 'ai-video-that-speaks-any-language',
    topic: 'Models',
    question: 'Can AI videos speak Spanish, Russian, Armenian or other languages?',
    metaTitle: 'AI Video With Speech in Any Language (Not Just English)',
    description: 'Most AI video models only speak English or Chinese well. Veo 3.1 and Gemini Omni can make characters talk in Spanish, Russian, Armenian, Italian and more.',
    deck: 'Yes, but only some models. Choosing the right one is the whole trick.',
    answer: 'Yes, but only some models do it well. On Hansora, Google Veo 3.1 (8-second clips) and Gemini Omni / Gemini Omni Flash (up to 10–15 seconds) can make characters speak languages like Spanish, Russian, Armenian, French or Italian. Most other video models, including Seedance, Kling, Wan, HappyWan, MAGI-2 and Grok, speak only English and Chinese reliably.',
    sections: [
      { id: 'how', h: 'How to make a talking video in your language', html: `
<ol>
<li>Write the exact line in quotes, in your language: <em>A woman in a café says in Spanish: “¡Hola! Bienvenidos a nuestro café.”</em></li>
<li>Choose Veo 3.1 Lite or Gemini Omni Flash for simple scenes, Gemini Omni or Veo 3.1 for cinematic ones.</li>
<li>Keep each spoken part under about 10 seconds.</li>
</ol>` },
      { id: 'long', h: 'Longer speech', html: `
<p>For a longer talk, split it into parts of up to 10 seconds and make one video per part with the same character image, then join them. Or make the video without speech and add a voiceover with Hansora text to speech.</p>` },
    ],
    faq: [
      { q: 'Does lip sync match the words?', a: 'Veo 3.1 and Gemini Omni generate the voice and mouth movement together, so speech usually looks natural. Check the result and regenerate if a word looks off.' },
      { q: 'Can I use my own voice?', a: 'You can record a voiceover and use Hansora’s voice changer, or use text to speech with the available voices.' },
    ],
    related: ['turn-photo-into-video-with-ai', 'veo-vs-kling-vs-seedance', 'longest-ai-video-generator'],
  },
  {
    slug: 'veo-vs-kling-vs-seedance',
    topic: 'Comparisons',
    question: 'Veo 3.1 vs Kling 4.0 vs Seedance 2.5: which should I use?',
    metaTitle: 'Veo 3.1 vs Kling 4.0 vs Seedance 2.5: Which AI Video Model?',
    description: 'A practical comparison of Veo 3.1, Kling 4.0, Seedance 2.5, HappyWan and Wan 3.0: length, resolution, speech languages and the best use for each.',
    deck: 'There is no single best model. Pick by length, speech language and how complex the scene is.',
    answer: 'Use Veo 3.1 for short, polished 8-second clips and for speech in languages other than English. Use Kling 4.0 or Seedance 2.5 for cinematic, multi-shot or action scenes up to 30 seconds. Use HappyWan when you need up to 45 seconds or a lower price for complex scenes, and Wan 3.0 for simple longer clips.',
    sections: [
      { id: 'table', h: 'Side-by-side', html: `
<div class="table-wrap"><table><thead><tr><th></th><th>Veo 3.1</th><th>Kling 4.0</th><th>Seedance 2.5</th><th>HappyWan</th><th>Wan 3.0</th></tr></thead><tbody>
<tr><th>Max length</th><td>8 s</td><td>30 s</td><td>30 s</td><td>45 s</td><td>30 s</td></tr>
<tr><th>Resolution</th><td>720p–4K</td><td>720p, 1080p</td><td>480p–1080p</td><td>480p–1080p</td><td>480p–1080p</td></tr>
<tr><th>Speech languages</th><td>Many</td><td>English, Chinese</td><td>English, Chinese</td><td>English, Chinese</td><td>English, Chinese</td></tr>
<tr><th>Best for</th><td>Short premium clips, any-language speech</td><td>Cinematic scenes, several references</td><td>Stories, trailers, ads</td><td>Long or complex at low cost</td><td>Simple 11–30 s clips</td></tr>
</tbody></table></div>` },
      { id: 'pick', h: 'Quick picks', html: `
<ul>
<li><strong>Talking ad in Spanish or Russian:</strong> Veo 3.1 or Gemini Omni.</li>
<li><strong>Fight scene, dance, several characters:</strong> Kling 4.0 or Seedance 2.5.</li>
<li><strong>40-second story in one shot:</strong> HappyWan.</li>
<li><strong>Cheap test of an idea:</strong> Grok Video or Kling 4.0 Flash.</li>
</ul>
<p>All of these run from one Hansora balance, so you can try the same prompt on two models and keep the better one.</p>` },
    ],
    faq: [
      { q: 'Which is the cheapest?', a: 'For complex scenes, HappyWan and Kling 4.0 Flash are among the lowest (about 122 credits per 10 s at 720p). For simple clips, Grok Video and Wan 3.0 are low-cost.' },
      { q: 'Which has the best quality?', a: 'Veo 3.1 Quality for short clips, Kling 4.0 and Seedance 2.5 for longer cinematic shots. Quality depends a lot on the prompt, so test.' },
    ],
    related: ['how-to-use-veo-3-1', 'how-to-use-kling-4', 'how-to-use-seedance-2-5'],
  },
  {
    slug: 'how-to-use-veo-3-1',
    topic: 'Models',
    question: 'How can I use Google Veo 3.1 without a Google subscription?',
    metaTitle: 'How to Use Veo 3.1 Without a Google Subscription',
    description: 'Use Google Veo 3.1 (Lite, Fast and Quality) pay-per-video on Hansora or inside ChatGPT: 8-second clips up to 4K with speech in many languages.',
    deck: 'Veo 3.1 is available pay-per-video on Hansora, on the website and inside ChatGPT.',
    answer: 'You can use Google Veo 3.1 on Hansora without any Google plan: sign up, choose Veo 3.1 Lite, Fast or Quality, type your prompt or upload a first frame, and pay for that one video with credits. Veo 3.1 makes 8-second clips at 1080p or 4K and can generate speech in many languages.',
    sections: [
      { id: 'versions', h: 'Lite, Fast or Quality?', html: `
<ul>
<li><strong>Veo 3.1 Lite:</strong> lowest price, 720p or 1080p, great for simple scenes and talking clips.</li>
<li><strong>Veo 3.1 Fast:</strong> stronger quality, 1080p or 4K.</li>
<li><strong>Veo 3.1 Quality:</strong> the premium version for the most polished results.</li>
</ul>` },
      { id: 'steps', h: 'Steps', html: `
<ol>
<li>Open <a href="${START('how-to-use-veo-3-1')}">Hansora</a> and pick a Veo 3.1 model.</li>
<li>Write the scene, including any dialogue in quotes.</li>
<li>Optional: add one image as the first frame, or two as first and last frame.</li>
<li>Generate and download. Or ask the Hansora app in ChatGPT: <em>“Make an 8-second Veo 3.1 video of …”</em></li>
</ol>` },
    ],
    faq: [
      { q: 'How long are Veo 3.1 videos?', a: '8 seconds per video. For longer videos, make several clips or use Kling 4.0, Seedance 2.5 or HappyWan.' },
      { q: 'Does Veo 3.1 make sound?', a: 'Yes, it can generate sound and speech with the video.' },
    ],
    related: ['veo-vs-kling-vs-seedance', 'ai-video-that-speaks-any-language', 'how-to-use-kling-4'],
  },
  {
    slug: 'how-to-use-kling-4',
    topic: 'Models',
    question: 'How do I use Kling 4.0 online?',
    metaTitle: 'How to Use Kling 4.0 Online (and Kling 4.0 Flash)',
    description: 'Use Kling 4.0 and Kling 4.0 Flash online on Hansora or in ChatGPT: up to 30-second cinematic videos, several reference images, pay per video.',
    deck: 'Kling 4.0 is available on Hansora with pay-per-video credits.',
    answer: 'Open Hansora, choose Kling 4.0 (or the cheaper Kling 4.0 Flash), write your prompt and optionally add reference images or videos, then generate. Kling 4.0 makes cinematic clips from 3 to 30 seconds at 720p or 1080p; it costs 190 / 284 credits per 10 seconds, and Kling 4.0 Flash costs 122 credits per 10 seconds at 720p.',
    sections: [
      { id: 'good', h: 'What Kling 4.0 is good at', html: `
<ul>
<li>Cinematic camera moves and action.</li>
<li>Keeping characters consistent using several reference images or videos.</li>
<li>Clips up to 30 seconds (Flash: up to 20 seconds).</li>
</ul>` },
      { id: 'steps', h: 'Steps', html: `
<ol>
<li>Go to <a href="${START('how-to-use-kling-4')}">Hansora</a> and pick Kling 4.0 or Kling 4.0 Flash.</li>
<li>Describe the scene shot by shot.</li>
<li>Add reference images of your character or product if needed.</li>
<li>Choose length and resolution, check the price, generate.</li>
</ol>
<p>Also available: Kling 3.0, Kling 3 Turbo, Kling 2.6, Kling 2.5 Turbo and Kling Motion Control.</p>` },
    ],
    faq: [
      { q: 'Kling 4.0 or Kling 4.0 Flash?', a: 'Flash is cheaper and great for most social videos at 720p. Choose Kling 4.0 for 1080p and the strongest results.' },
      { q: 'Can Kling speak other languages?', a: 'Kling handles English and Chinese speech. For other languages use Veo 3.1 or Gemini Omni.' },
    ],
    related: ['veo-vs-kling-vs-seedance', 'make-a-character-copy-moves-from-a-video', 'how-to-use-seedance-2-5'],
  },
  {
    slug: 'how-to-use-seedance-2-5',
    topic: 'Models',
    question: 'How do I use Seedance 2.5?',
    metaTitle: 'How to Use Seedance 2.5 and Seedance 2.5 Flash Online',
    description: 'Use Seedance 2.5 and Seedance 2.5 Flash on Hansora for story-driven, multi-scene AI videos up to 30 seconds. Pay per video, also inside ChatGPT.',
    deck: 'Seedance 2.5 is built for stories, trailers and ads.',
    answer: 'Choose Seedance 2.5 on Hansora, write a detailed prompt (scenes, characters, camera), add reference images, videos or audio if you have them, and generate. It makes cinematic, multi-scene videos from 4 to 30 seconds at up to 1080p. Seedance 2.5 Flash is a cheaper version at 480p or 720p.',
    sections: [
      { id: 'prompt', h: 'How to write a Seedance prompt', html: `
<p>Seedance follows detailed prompts well. Describe each shot in order:</p>
<blockquote><p>Shot 1: wide shot of a neon city at night, rain. Shot 2: close-up of a courier on a bike, looking back. Shot 3: drone shot following the bike through traffic. Cinematic, 24fps.</p></blockquote>` },
      { id: 'price', h: 'Price', html: `
<p>Seedance 2.5 Flash costs 130 / 250 credits per 10 seconds at 480p / 720p. The full Seedance 2.5 is shown with its exact price before you generate.</p>` },
    ],
    faq: [
      { q: 'Seedance 2.5 or Kling 4.0?', a: 'Both are strong for cinematic scenes. Kling 4.0 is usually cheaper; Seedance 2.5 shines with long, detailed story prompts. Try both from one balance.' },
      { q: 'Can I use it in ChatGPT?', a: 'Yes, ask the Hansora app for a Seedance 2.5 video.' },
    ],
    related: ['veo-vs-kling-vs-seedance', 'how-to-use-kling-4', 'make-a-product-ad-video-with-ai'],
  },
  {
    slug: 'where-to-use-nano-banana-pro',
    topic: 'Images',
    question: 'Where can I use Nano Banana Pro?',
    metaTitle: 'Where to Use Nano Banana Pro (and Nano Banana 3) Online',
    description: 'Use Nano Banana Pro, Nano Banana 3 and GPT Image on Hansora or inside ChatGPT for studio-quality images, photo edits and up to 14 reference images.',
    deck: 'Nano Banana Pro and the newer Nano Banana 3 are both on Hansora.',
    answer: 'You can use Nano Banana Pro on Hansora, on the website or through the Hansora app in ChatGPT. Upload up to several reference photos, describe the edit or the new image, and generate in 1K, 2K or 4K. The newer Nano Banana 3 adds up to 14 reference images and up to 8K.',
    sections: [
      { id: 'uses', h: 'What people use it for', html: `
<ul>
<li>Product photos on clean or styled backgrounds.</li>
<li>Combining several photos into one scene.</li>
<li>Posters, thumbnails and ads with readable text.</li>
<li>Restyling a photo (season, lighting, art style).</li>
</ul>` },
      { id: 'alts', h: 'Other image models on Hansora', html: `
<p>GPT Image 2.6 (best prompt-following and text in images), Seedream 5.0 Pro and 5.5, FLUX 3 Klein (low cost), Grok Image and more, all from one balance.</p>` },
    ],
    faq: [
      { q: 'Nano Banana Pro or GPT Image?', a: 'Nano Banana Pro is great for photo realism and combining images; GPT Image 2.6 is strongest at following long prompts and putting exact text in images.' },
      { q: 'Can I then turn the image into a video?', a: 'Yes. Use the image as the first frame or reference for a video model in the same account.' },
    ],
    related: ['turn-photo-into-video-with-ai', 'make-a-product-ad-video-with-ai', 'can-chatgpt-make-videos'],
  },
  {
    slug: 'make-tiktok-reels-shorts-with-ai',
    topic: 'How-to',
    question: 'How do I make TikTok, Reels and Shorts videos with AI?',
    metaTitle: 'How to Make TikTok, Reels and YouTube Shorts With AI',
    description: 'Make vertical 9:16 AI videos for TikTok, Instagram Reels and YouTube Shorts: generate clips, add captions and voiceover, and post. Step-by-step guide.',
    deck: 'Generate vertical clips, add a hook, captions and sound, then post.',
    answer: 'Generate a vertical 9:16 clip with an AI video model (Grok Video or Wan 3.0 for simple scenes, Kling 4.0 or Seedance 2.5 for cinematic ones), add a voiceover or music, and put captions on it. Hansora’s Motion Studio turns a talking-head video into a Reels-style edit with animated captions, so you can do it all in one place.',
    sections: [
      { id: 'steps', h: 'A simple workflow', html: `
<ol>
<li><strong>Hook first:</strong> plan the first 2 seconds; that is what stops the scroll.</li>
<li><strong>Generate vertical clips</strong> (aspect ratio 9:16), 5–15 seconds each.</li>
<li><strong>Add sound:</strong> a Hansora song, sound effects, or a text-to-speech voiceover.</li>
<li><strong>Captions:</strong> use Motion Studio for animated captions, or your editor.</li>
<li><strong>Post often:</strong> test several hooks; keep the ones that get watched.</li>
</ol>` },
      { id: 'ideas', h: 'Ideas that work well', html: `
<ul><li>Animated product shots.</li><li>“What if…” scenes and mini stories.</li><li>Before/after transformations.</li><li>Your photo brought to life.</li></ul>` },
    ],
    faq: [
      { q: 'Can I post AI videos on TikTok?', a: 'Yes, but follow each platform’s rules for AI content and label it where they require it.' },
      { q: 'How much does a short cost?', a: 'A simple 6–10 second clip is often under 100 credits (about $1).' },
    ],
    related: ['make-a-product-ad-video-with-ai', 'how-much-does-an-ai-video-cost', 'make-a-song-with-ai'],
  },
  {
    slug: 'make-a-product-ad-video-with-ai',
    topic: 'How-to',
    question: 'How do I make a product ad video with AI?',
    metaTitle: 'How to Make a Product Ad Video With AI (Fast and Cheap)',
    description: 'Make a product ad with AI: create a clean product image, animate it with Kling, Seedance or Veo, add music and a voiceover, and export for social ads.',
    deck: 'Start from a good product image, animate it, then add sound and text.',
    answer: 'Start with a clean product photo (or create one with Nano Banana Pro or GPT Image), animate it with a video model such as Kling 4.0, Seedance 2.5 or Veo 3.1 using a short motion brief, then add music or a voiceover and your offer text. On Hansora all of these steps use one credit balance.',
    sections: [
      { id: 'steps', h: 'Step by step', html: `
<ol>
<li><strong>Product image:</strong> upload your photo or generate a styled scene around it.</li>
<li><strong>Motion:</strong> “the bottle slowly rotates, light sweeps across the label, camera pushes in”.</li>
<li><strong>Keep the label exact:</strong> say “keep the logo and text unchanged”; use the photo as the first frame.</li>
<li><strong>Sound:</strong> generate a short music track or voiceover.</li>
<li><strong>Export</strong> in 9:16 for Reels/TikTok and 1:1 or 16:9 for other placements.</li>
</ol>` },
    ],
    faq: [
      { q: 'Will the AI change my logo?', a: 'It can. Use your real photo as the first frame, ask to keep the text unchanged, and check every frame before publishing.' },
      { q: 'How long should an ad be?', a: '6–15 seconds works well for social ads.' },
    ],
    related: ['make-tiktok-reels-shorts-with-ai', 'where-to-use-nano-banana-pro', 'how-to-use-seedance-2-5'],
  },
  {
    slug: 'make-a-character-copy-moves-from-a-video',
    topic: 'How-to',
    question: 'How can I make a character copy the moves from a video?',
    metaTitle: 'Make a Character Copy Moves From a Video (AI Motion Control)',
    description: 'Use AI motion control to make a character or illustration copy the dance or movement from a video: upload the character image and the motion video.',
    deck: 'Motion control copies the movement from one video onto your character.',
    answer: 'Use a motion control model such as Kling Motion Control on Hansora: upload an image of your character and a video with the movement you want (a dance, a gesture, a walk), and the model animates your character with that motion at 720p or 1080p.',
    sections: [
      { id: 'steps', h: 'Steps', html: `
<ol>
<li>Pick <strong>Kling Motion Control</strong> on <a href="${START('make-a-character-copy-moves-from-a-video')}">Hansora</a>.</li>
<li>Upload the character image: a full body, clearly visible.</li>
<li>Upload the motion video: one person, simple background, the whole body in frame.</li>
<li>Generate and download.</li>
</ol>` },
      { id: 'rules', h: 'Use it responsibly', html: `
<p>Use characters, mascots, illustrations or your own photos. Do not animate real people without their permission or create content that pretends to be someone else.</p>` },
    ],
    faq: [
      { q: 'Does it work with cartoons?', a: 'Yes, illustrated and 3D characters work well when the body is clearly visible.' },
      { q: 'How long can the motion be?', a: 'Short clips work best. Check the price card for the exact length and cost.' },
    ],
    related: ['turn-photo-into-video-with-ai', 'how-to-use-kling-4', 'make-tiktok-reels-shorts-with-ai'],
  },
  {
    slug: 'make-a-song-with-ai',
    topic: 'Audio',
    question: 'How do I make a song with AI?',
    metaTitle: 'How to Make a Song With AI (Lyrics, Style and Vocals)',
    description: 'Make a full song with AI: write or generate lyrics, choose a style, and get a finished track with vocals or an instrumental, on Hansora or in ChatGPT.',
    deck: 'Give it a topic or lyrics and a style; get a finished track.',
    answer: 'Use an AI song generator: give a topic or your own lyrics, choose a style (pop, rap, rock, lo-fi…) and whether you want vocals or an instrumental, then generate. Hansora’s Song creation does this on the website or inside ChatGPT, and you can add sound effects or a voiceover in the same account.',
    sections: [
      { id: 'tips', h: 'Tips', html: `
<ul>
<li>Describe mood, tempo and instruments: “upbeat summer pop, 120 bpm, female vocals, acoustic guitar”.</li>
<li>Use your own lyrics for a personal song (birthday, brand jingle).</li>
<li>Pair it with a video: make the clip, then generate music to match.</li>
</ul>` },
    ],
    faq: [
      { q: 'Can I make an instrumental only?', a: 'Yes, ask for an instrumental track.' },
      { q: 'What about sound effects?', a: 'Sound Effects costs 5 credits for up to 10 seconds and 10 credits for 10–30 seconds.' },
    ],
    related: ['make-tiktok-reels-shorts-with-ai', 'can-chatgpt-make-videos', 'ai-video-that-speaks-any-language'],
  },
  {
    slug: 'alternatives-to-sora',
    topic: 'Comparisons',
    question: 'What are good alternatives to Sora for AI video?',
    metaTitle: 'Alternatives to Sora for AI Video in 2026',
    description: 'Looking for a Sora alternative? Compare Veo 3.1, Kling 4.0, Seedance 2.5, HappyWan and Wan 3.0 — all available pay-per-video on Hansora and in ChatGPT.',
    deck: 'If you want other strong video models, several are available pay-per-video.',
    answer: 'Strong alternatives for AI video include Google Veo 3.1 (short premium clips with speech in many languages), Kling 4.0 and Seedance 2.5 (cinematic scenes up to 30 seconds), HappyWan (up to 45 seconds) and Wan 3.0 (simple longer clips). Hansora gives you all of them with one pay-per-video balance, on the web or inside ChatGPT.',
    sections: [
      { id: 'pick', h: 'Which to try first', html: `
<ul>
<li><strong>Realistic short clip with dialogue:</strong> Veo 3.1.</li>
<li><strong>Cinematic action or story:</strong> Kling 4.0 or Seedance 2.5.</li>
<li><strong>Longest single video:</strong> HappyWan, up to 45 s.</li>
<li><strong>Lowest cost for testing ideas:</strong> Grok Video, Kling 4.0 Flash.</li>
</ul>
<p>See the full <a href="../veo-vs-kling-vs-seedance/">model comparison</a>.</p>` },
    ],
    faq: [
      { q: 'Can I use these inside ChatGPT?', a: 'Yes, with the Hansora app in ChatGPT.' },
      { q: 'Do I need a subscription?', a: 'No, Hansora works with credit packs; subscriptions are optional.' },
    ],
    related: ['veo-vs-kling-vs-seedance', 'longest-ai-video-generator', 'ai-video-generator-without-subscription'],
  },
  {
    slug: 'how-much-does-an-ai-video-cost',
    topic: 'Costs',
    question: 'How much does it cost to make an AI video?',
    metaTitle: 'How Much Does an AI Video Cost? Real Prices per Model',
    description: 'Real prices for AI video: about $1–2 for a 10-second 720p clip, about $6 for 45 seconds. Credit prices for Kling 4.0, HappyWan, Wan 3.0, MAGI-2 and more.',
    deck: 'Usually about $1–2 for a 10-second 720p clip. Here are real numbers.',
    answer: 'On Hansora, a 10-second AI video at 720p usually costs about 90 to 200 credits, roughly $1 to $2.20 at the $9.99 pack rate (900 credits), and less with bigger packs. A 45-second HappyWan video at 720p is 547 credits (about $6). You see the exact price before every generation, and failed generations are not charged.',
    sections: [
      { id: 'table', h: 'Price per 10 seconds', html: `
<div class="table-wrap"><table><thead><tr><th>Model</th><th>Credits per 10 s</th><th>≈ US$ at $9.99 pack</th></tr></thead><tbody>
<tr><th>Wan 3.0, 720p</th><td>91</td><td>$1.01</td></tr>
<tr><th>MAGI-2, 1080p</th><td>115</td><td>$1.28</td></tr>
<tr><th>HappyWan, 720p</th><td>122</td><td>$1.35</td></tr>
<tr><th>Kling 4.0 Flash, 720p</th><td>122</td><td>$1.35</td></tr>
<tr><th>Kling 4.0, 720p / 1080p</th><td>190 / 284</td><td>$2.11 / $3.15</td></tr>
<tr><th>Seedance 2.5 Flash, 480p / 720p</th><td>130 / 250</td><td>$1.44 / $2.78</td></tr>
<tr><th>HappyWan, 1080p</th><td>243</td><td>$2.70</td></tr>
</tbody></table></div>
<p>Other models (Veo 3.1, Grok Video, Gemini Omni, Seedance 2.5) show their price on the model card before you generate. Prices can change; the card is always current.</p>` },
      { id: 'packs', h: 'Credit packs', html: `
<p>Packs are $9.99, $19.99, $49.99 and $99.99, with more credits per dollar on bigger packs. Optional monthly plans are on the <a href="https://hansora.co/pricing.html">pricing page</a>. New accounts get free credits for a first short video.</p>` },
    ],
    faq: [
      { q: 'What is the cheapest way to try?', a: 'Use your free credits on a short Grok Video or Wan 3.0 clip, then buy the smallest pack.' },
      { q: 'Am I charged if a video fails?', a: 'No. Failed generations are not charged.' },
    ],
    related: ['ai-video-generator-without-subscription', 'veo-vs-kling-vs-seedance', 'longest-ai-video-generator'],
  },
];
