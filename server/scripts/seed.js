const bcrypt = require("bcrypt");
const db = require("../db/pool");
const env = require("../config/env");

const productDescription = `A polished, practical system for setting calories, mastering macros, building repeatable meals, and making progress without bouncing between random diets. Includes macro calculation, meal planning, supplement clarity, and high-protein recipe frameworks.`;

const faqs = [
  {
    question: "Who is the eBook for?",
    answer: "It is built for lifters who want a clear nutrition system for fat loss, lean muscle gain, meal planning, and macro tracking without relying on random diet rules.",
  },
  {
    question: "What do I get after buying the book?",
    answer: "You get instant access to the digital nutrition blueprint, including macro guidance, meal-planning frameworks, supplement clarity, and high-protein recipe ideas.",
  },
  {
    question: "Can beginners use the nutrition plan?",
    answer: "Yes. The book breaks the process into practical steps, so beginners can set targets confidently while more advanced athletes can refine their current approach.",
  },
  {
    question: "How is coaching different from the eBook?",
    answer: "The eBook gives you the complete framework to follow on your own. Coaching adds personal feedback, adjustments, accountability, and a plan shaped around your body, schedule, and goals.",
  },
  {
    question: "Do I need coaching to get results from the book?",
    answer: "No. The book is designed to be used independently. Coaching is best if you want closer guidance, faster troubleshooting, and ongoing support from Moataz.",
  },
  {
    question: "How do I ask about coaching availability?",
    answer: "Use the contact page to send your goals, current training level, and what you need help with. The team can then guide you on the best next step.",
  },
];

const testimonials = [
  {
    customer_name: "Ahmed R.",
    role: "12-week cut",
    review_text: "The macro setup finally made sense. I kept strength high while dropping weight consistently.",
    rating: 5,
  },
  {
    customer_name: "Sarah J.",
    role: "Lifestyle transformation",
    review_text: "Simple, direct, and realistic. The meal structure helped me stay consistent for the first time.",
    rating: 5,
  },
  {
    customer_name: "Youssef M.",
    role: "Lean bulk",
    review_text: "I stopped overeating randomly and started gaining with control. The guide is very practical.",
    rating: 5,
  },
];

async function seed() {
  const passwordHash = await bcrypt.hash(env.adminSeedPassword, 12);
  await db.query(
    `INSERT INTO admin_users (name,email,password_hash)
     VALUES ($1,$2,$3)
     ON CONFLICT (email) DO UPDATE SET name=EXCLUDED.name, password_hash=EXCLUDED.password_hash`,
    [env.adminSeedName, env.adminSeedEmail, passwordHash],
  );

  await db.query(
    `INSERT INTO products
      (name, slug, description, short_description, price, discount_price, category, status, featured, stock_type, product_type, download_link)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'active',true,'unlimited','digital',$8)
     ON CONFLICT (slug) DO UPDATE SET
      name=EXCLUDED.name, description=EXCLUDED.description, short_description=EXCLUDED.short_description,
      price=EXCLUDED.price, discount_price=EXCLUDED.discount_price, category=EXCLUDED.category,
      status='active', featured=true, download_link=EXCLUDED.download_link`,
    [
      "Elite Nutrition Blueprint",
      "elite-nutrition-blueprint",
      productDescription,
      "The complete blueprint for performance nutrition, macro tracking, and sustainable physique change.",
      1200,
      960,
      "Nutrition eBook",
      "https://example.com/replace-with-real-ebook-link.pdf",
    ],
  );

  await db.query(
    `INSERT INTO website_settings
      (id, website_name, contact_email, phone, social_links, hero_title, hero_subtitle, hero_button_text, about_section, benefits, cta_text, content)
     VALUES (1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (id) DO UPDATE SET
      website_name=EXCLUDED.website_name, contact_email=EXCLUDED.contact_email, phone=EXCLUDED.phone,
      social_links=EXCLUDED.social_links, hero_title=EXCLUDED.hero_title, hero_subtitle=EXCLUDED.hero_subtitle,
      hero_button_text=EXCLUDED.hero_button_text, about_section=EXCLUDED.about_section,
      benefits=EXCLUDED.benefits, cta_text=EXCLUDED.cta_text, content=EXCLUDED.content`,
    [
      "Moataz Hafez",
      "support@moatazhafez.com",
      "+20 100 000 0000",
      JSON.stringify({ instagram: "https://instagram.com", youtube: "https://youtube.com", tiktok: "https://tiktok.com" }),
      "Master your nutrition. Build your best physique.",
      "Stop guessing. Start growing. The ultimate science-based blueprint for bodybuilding nutrition and elite conditioning.",
      "Buy the eBook",
      JSON.stringify({
        title: "Moataz Hafez",
        text: "With over a decade of experience in elite physique conditioning and metabolic health, Moataz simplifies the complex science of bodybuilding nutrition.",
        stats: [
          { value: "620K+", label: "Followers" },
          { value: "15K+", label: "Transformations" },
          { value: "10+", label: "Years coaching" },
        ],
      }),
      JSON.stringify([
        { title: "Lose Fat Without Panic", text: "Use steady adjustments instead of aggressive crashes that ruin training." },
        { title: "Build Lean Muscle", text: "Match food intake with progressive training and recovery demands." },
        { title: "Eat With Structure", text: "Plan meals, portions, and substitutions without losing flexibility." },
        { title: "Track Like an Athlete", text: "Understand the numbers that matter and ignore the noise." },
      ]),
      "Ready to stop guessing and start building?",
      JSON.stringify({
        promo_strip: ["Limited offer: 20% this week", "Use LAUNCH20", "Digital access"],
        ctaSubtitle: "Secure your copy of the Ultimate Nutrition Blueprint and start your transformation today.",
        heroProofItems: [
          { icon: "↓", label: "Digital download" },
          { icon: "%", label: "Nutrition formulas" },
          { icon: "+", label: "Macros & recipes" },
        ],
        blueprint: [
          { number: "01", title: "Precision macro calculations", text: "Set repeatable protein, fats, and carbs for your metabolic rate and training volume.", tag: "Macros" },
          { number: "02", title: "Meal planning", text: "Done-for-you frameworks for shredding, lean gain, grocery planning, and weekly prep.", tag: "Structure" },
          { number: "03", title: "Supplementation", text: "The science of what works and what wastes money.", tag: "Clarity" },
          { number: "04", title: "100+ custom recipes", text: "High-protein meals that make sticking to your diet easier.", tag: "Recipes" },
        ],
      }),
    ],
  );

  for (let index = 0; index < testimonials.length; index += 1) {
    const item = testimonials[index];
    await db.query(
      `INSERT INTO testimonials (customer_name, role, review_text, rating, active, sort_order)
       SELECT $1::varchar,$2::varchar,$3::text,$4::integer,true,$5::integer
       WHERE NOT EXISTS (SELECT 1 FROM testimonials WHERE customer_name=$1::varchar AND review_text=$3::text)`,
      [item.customer_name, item.role, item.review_text, item.rating, index],
    );
  }

  for (let index = 0; index < faqs.length; index += 1) {
    const item = faqs[index];
    await db.query(
      `INSERT INTO faqs (question, answer, active, sort_order)
       SELECT $1::text,$2::text,true,$3::integer
       WHERE NOT EXISTS (SELECT 1 FROM faqs WHERE question=$1::text)`,
      [item.question, item.answer, index],
    );
  }

  await db.query(
    `INSERT INTO promo_codes (code, name, discount_type, discount_value, start_date, end_date, usage_limit, minimum_order_amount, active)
     VALUES ('LAUNCH20','Launch Offer','percentage',20,NOW() - INTERVAL '1 day',NOW() + INTERVAL '30 days',100,0,true)
     ON CONFLICT (code) DO NOTHING`,
  );

  await db.pool.end();
  console.log(`Seed complete. Admin: ${env.adminSeedEmail} / ${env.adminSeedPassword}`);
}

seed().catch(async (error) => {
  console.error(error);
  await db.pool.end();
  process.exit(1);
});
