const db = require("../db/pool");

async function get() {
  const { rows } = await db.query("SELECT * FROM website_settings WHERE id=1");
  return rows[0] || null;
}

async function update(body) {
  const existing = await get();
  const next = { ...existing, ...body };
  const { rows } = await db.query(
    `INSERT INTO website_settings
      (id, website_name, logo_url, contact_email, phone, social_links, hero_title, hero_subtitle, hero_button_text, hero_image_url, about_section, benefits, cta_text, content)
     VALUES (1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (id) DO UPDATE SET
      website_name=EXCLUDED.website_name, logo_url=EXCLUDED.logo_url, contact_email=EXCLUDED.contact_email, phone=EXCLUDED.phone,
      social_links=EXCLUDED.social_links, hero_title=EXCLUDED.hero_title, hero_subtitle=EXCLUDED.hero_subtitle,
      hero_button_text=EXCLUDED.hero_button_text, hero_image_url=EXCLUDED.hero_image_url, about_section=EXCLUDED.about_section,
      benefits=EXCLUDED.benefits, cta_text=EXCLUDED.cta_text, content=EXCLUDED.content
     RETURNING *`,
    [
      next.website_name || "Moataz Hafez",
      next.logo_url || null,
      next.contact_email || null,
      next.phone || null,
      JSON.stringify(next.social_links || {}),
      next.hero_title || null,
      next.hero_subtitle || null,
      next.hero_button_text || null,
      next.hero_image_url || null,
      JSON.stringify(next.about_section || {}),
      JSON.stringify(next.benefits || []),
      next.cta_text || null,
      JSON.stringify(next.content || {}),
    ],
  );
  return rows[0];
}

module.exports = { get, update };
