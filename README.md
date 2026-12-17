<p align="center"><img src="icons/logo.png" alt="NutriFit" width="260"></p>

# NutriFit

A mobile-first web app to see what is in your food, track water and keep a skin care routine.
It includes Kerala, South Indian and other Indian foods.

**Open the app:** https://gabrielbinoy-cracker.github.io/nutrifit/

## Features
- Sign in with Google
- Calories, carbohydrates, protein, fat, fiber, vitamins and minerals, with the foods they came from
- Log meals by AI photo scan, search, typing or manual entry
- AI nutrition assistant
- Water tracker with quick-add buttons and reminders
- Morning and night skin care routine
- History with weekly and monthly summaries

NutriFit shows what you ate. It is not a weight-loss or weight-gain app and sets no calorie targets.

## Add to your iPhone
1. Open the link in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Open NutriFit and continue with Google.

Reminders appear while the app is open. Reminders with the app closed need push setup, which may not be enabled.

## Please read
- **Food values are approximate estimates.** They are not IFCT or laboratory data. Some nutrients are unavailable.
- **Photo scans are estimates.** Check the food and quantity before saving.
- **Not medical advice.** Ask a doctor or registered dietitian about health conditions or diets.
- For ages 18 and over.

## Your data
- Your Google name and email are used to create your account.
- Profile details and your food, water and skin care entries are stored in a Supabase database. Other users cannot
  see them. The person who runs this app has administrator access to the database.
- AI features use Google's free Gemini API. Scanning sends your photo. The assistant sends your question, that day's
  food diary and your dietary preference. On the free service **Google may use this to improve its products and human
  reviewers may read it**, so do not include faces, names, health conditions or other personal details.
  NutriFit does not store photos.
- To have your account and data deleted, contact the person who runs this app.

## Run your own copy
Plain HTML, CSS and JavaScript with no build step, plus Supabase.

1. Create a Supabase project. Run `supabase/schema.sql`, then `supabase/seed.sql`.
2. Enable the Google provider in Supabase Authentication and add your site URL.
3. Deploy `supabase/functions/ai/index.ts` as an Edge Function named `ai`, with JWT verification off
   (the function checks the signed-in user itself). Set the secrets `GEMINI_API_KEY` (free key from Google AI Studio, with billing off), `ALLOWED_ORIGIN`
   and `AI_DAILY_LIMIT`.
4. Put your project URL and publishable key in `config.js`.
5. Publish with GitHub Pages.

Never commit secret keys. Only the publishable key belongs in `config.js`.
