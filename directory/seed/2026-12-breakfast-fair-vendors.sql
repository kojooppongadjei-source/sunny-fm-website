-- CCC&B founding listings: Breakfast Fair 2026 vendors (14 listings)
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to run more than once: a listing whose slug already exists is skipped.
--
-- Every listing goes in as status 'pending', so nothing shows on sunnygh.com/directory
-- until you approve it in sunnygh.com/directory/admin.html.
-- Phone, town and contact fields are left blank where the vendor's logo/flyer gave
-- none. Fill those in from the admin page (or when the vendor claims it) before approving.
--
-- Logos are served from the site itself: https://sunnygh.com/directory/logos/<file>
-- so this branch must be merged and deployed before the logos show.

insert into businesses
  (slug, name, category, region, town, address, description, hours, church,
   phone, whatsapp, email, website, logo_url, contact_name, contact_phone, status)
select v.slug, v.name, v.category, v.region, v.town, v.address, v.description, null, null,
       v.phone, v.whatsapp, null, null,
       'https://sunnygh.com/directory/logos/' || v.logo, 'Breakfast Fair 2026', v.phone, 'pending'
from (values
  ('hamper-centre', 'Hamper Centre', 'Shops', 'Greater Accra', '', null,
   'Christmas and New Year hampers for staff, clients and business partners. Five corporate packages from GHS 600 to GHS 2,000, with food items selected by an in-house dietitian and a personalised Christmas card in every hamper. 5% of proceeds go to a school for children with special needs. Brochure: https://sunnygh.com/directory/logos/hamper-centre-corporate-gifting-2026.pdf',
   '0246622268', '0246622268', 'hamper-centre.webp'),

  ('lilac-fabrics', 'Lilac Fabrics', 'Shops', 'Greater Accra', 'Abelemkpe', null,
   'Premium kente fabrics in a range of colours and weaves, for weddings, celebrations and everyday wear. Call or WhatsApp to order.',
   '0547070159', '0547070159', 'lilac-fabrics.webp'),

  ('danquahdolls-perfumery', 'Danquahdolls Perfumery', 'Health & Beauty', 'Greater Accra', '', null,
   'Perfumes and fragrances for men and women from Danquahdolls Perfumery.',
   '', null, 'danquahdolls-perfumery.webp'),

  ('reed-diffusers-ghana', 'Reed Diffusers Ghana', 'Home & Garden', 'Greater Accra', '', null,
   'Reed diffusers and home fragrance for homes, offices and gifts. Diffuser Wura Papapaaa.',
   '', null, 'reed-diffusers-ghana.webp'),

  ('rays-mix', 'Rays Mix', 'Manufacturing & Wholesale', 'Greater Accra', '', null,
   'Rays Mix food products. We make your day brighter.',
   '', null, 'rays-mix.webp'),

  ('palmtouch-ventures', 'Palmtouch Ventures', 'Bars & Restaurants', 'Greater Accra', '', null,
   'Palmtouch Ventures provides catering and food services, for quality.',
   '', null, 'palmtouch-ventures.webp'),

  ('precious-wellness-center', 'Precious Wellness Center', 'Health & Beauty', 'Greater Accra', '', null,
   'Precious Wellness Center offers lifestyle and health services.',
   '', null, 'precious-wellness-center.webp'),

  ('weekend-treats', 'Weekend Treats', 'Bars & Restaurants', 'Greater Accra', '', null,
   'Weekend Treats serves home-style food and treats. Better food, better mood.',
   '', null, 'weekend-treats.webp'),

  ('body-pride-lingerie', 'Body Pride Lingerie', 'Shops', 'Greater Accra', '', null,
   'Body Pride Lingerie sells lingerie and intimate apparel for women.',
   '', null, 'body-pride-lingerie.webp'),

  ('wivestaya-meal-prep', 'WivesTaya Meal Prep Services', 'Bars & Restaurants', 'Greater Accra', '', null,
   'Ready-made stews, soups, sauces and protein, customised as you want. Freeze, defrost, use. Nutritious meals that make cooking easier, hand delivered to you. Your cooking prayers answered.',
   '', null, 'wivestaya-meal-prep.webp'),

  ('eves-kids-wears', 'Eve''s Kids Wears', 'Shops', 'Greater Accra', '', null,
   'Clothing for babies and children from Eve''s Kids Wears. Style them up. Second line: 054 907 7914.',
   '0572717745', null, 'eves-kids-wears.webp'),

  ('everything-bags-by-hnb', 'Everything Bags by HnB', 'Shops', 'Greater Accra', '', null,
   'Handbags, travel bags and luggage from Everything Bags by HnB. Second line: 059 870 9823. Facebook, Instagram and TikTok: @everythingbagsbyHnB.',
   '0554957920', null, 'everything-bags-by-hnb.webp'),

  ('kplim-farms', 'Kplim Farms', 'Agriculture, Fishing & Mining', 'Greater Accra', '', null,
   'Kplim Farms: anything rabbit. Rabbit farming and rabbit products.',
   '', null, 'kplim-farms.webp'),

  ('hineni-unwrapping-2027-retreat', 'Hineni: The Unwrapping 2027 Retreat', 'Churches & Ministries', 'Greater Accra', 'Prampram', 'City of Shiloh, Tsopoli, near Prampram',
   'The Unwrapping 2027 Retreat by Hineni (Purity, Power & Purpose), 17 to 20 December 2026 at the City of Shiloh, Tsopoli, near Prampram. Theme: The Remnant Resolve.',
   '', null, 'hineni-unwrapping-retreat.webp')
) as v(slug, name, category, region, town, address, description, phone, whatsapp, logo)
where not exists (select 1 from businesses b where b.slug = v.slug);
