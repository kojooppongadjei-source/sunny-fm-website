-- CCC&B founding listings: Breakfast Fair 2026 vendors (14 listings)
--
-- ALREADY RUN on 2 Dec 2026 (Supabase SQL Editor, in two parts): all 14 inserted as 'pending'.
-- Kept for the record. Safe to re-run: a listing whose slug already exists is skipped.
-- Approve and complete listings (phones, towns) in directory/admin.html.
-- Logos are served from https://sunnygh.com/directory/logos/<file> once this branch is merged.

-- Part 1
insert into businesses
  (slug, name, category, region, town, address, description, phone, whatsapp, logo_url, contact_name, contact_phone, status)
select v.slug, v.name, v.category, 'Greater Accra', v.town, null, v.description, v.phone, v.whatsapp,
       'https://sunnygh.com/directory/logos/' || v.logo, 'Breakfast Fair 2026', v.phone, 'pending'
from (values
  ('hamper-centre', 'Hamper Centre', 'Shops', '', 'Christmas and New Year corporate hampers for staff, clients and partners. Five packages from GHS 600 to GHS 2,000, each with a personalised Christmas card.', '0246622268', '0246622268', 'hamper-centre.webp'),
  ('lilac-fabrics', 'Lilac Fabrics', 'Shops', 'Abelemkpe', 'Premium kente fabrics for weddings, celebrations and everyday wear. Call or WhatsApp to order.', '0547070159', '0547070159', 'lilac-fabrics.webp'),
  ('danquahdolls-perfumery', 'Danquahdolls Perfumery', 'Health & Beauty', '', 'Perfumes and fragrances for men and women from Danquahdolls Perfumery.', '', null, 'danquahdolls-perfumery.webp'),
  ('reed-diffusers-ghana', 'Reed Diffusers Ghana', 'Home & Garden', '', 'Reed diffusers and home fragrance for homes, offices and gifts. Diffuser Wura Papapaaa.', '', null, 'reed-diffusers-ghana.webp'),
  ('rays-mix', 'Rays Mix', 'Manufacturing & Wholesale', '', 'Rays Mix food products. We make your day brighter.', '', null, 'rays-mix.webp'),
  ('palmtouch-ventures', 'Palmtouch Ventures', 'Bars & Restaurants', '', 'Palmtouch Ventures provides catering and food services, for quality.', '', null, 'palmtouch-ventures.webp'),
  ('precious-wellness-center', 'Precious Wellness Center', 'Health & Beauty', '', 'Precious Wellness Center offers lifestyle and health services.', '', null, 'precious-wellness-center.webp')
) as v(slug, name, category, town, description, phone, whatsapp, logo)
where not exists (select 1 from businesses b where b.slug = v.slug);

-- Part 2
insert into businesses
  (slug, name, category, region, town, address, description, phone, whatsapp, logo_url, contact_name, contact_phone, status)
select v.slug, v.name, v.category, 'Greater Accra', v.town, v.address, v.description, v.phone, null,
       'https://sunnygh.com/directory/logos/' || v.logo, 'Breakfast Fair 2026', v.phone, 'pending'
from (values
  ('weekend-treats', 'Weekend Treats', 'Bars & Restaurants', '', null, 'Weekend Treats serves home-style food and treats. Better food, better mood.', '', 'weekend-treats.webp'),
  ('body-pride-lingerie', 'Body Pride Lingerie', 'Shops', '', null, 'Body Pride Lingerie sells lingerie and intimate apparel for women.', '', 'body-pride-lingerie.webp'),
  ('wivestaya-meal-prep', 'WivesTaya Meal Prep Services', 'Bars & Restaurants', '', null, 'Ready-made stews, soups, sauces and protein. Freeze, defrost, use. Hand delivered to you.', '', 'wivestaya-meal-prep.webp'),
  ('eves-kids-wears', 'Eve’s Kids Wears', 'Shops', '', null, 'Clothing for babies and children. Style them up. Second line: 0549077914.', '0572717745', 'eves-kids-wears.webp'),
  ('everything-bags-by-hnb', 'Everything Bags by HnB', 'Shops', '', null, 'Handbags, travel bags and luggage. Second line: 0598709823. Socials: @everythingbagsbyHnB.', '0554957920', 'everything-bags-by-hnb.webp'),
  ('kplim-farms', 'Kplim Farms', 'Agriculture, Fishing & Mining', '', null, 'Kplim Farms: anything rabbit. Rabbit farming and rabbit products.', '', 'kplim-farms.webp'),
  ('hineni-unwrapping-2027-retreat', 'Hineni: The Unwrapping 2027 Retreat', 'Churches & Ministries', 'Prampram', 'City of Shiloh, Tsopoli, near Prampram', 'The Unwrapping 2027 Retreat by Hineni, 17 to 20 December 2026. Theme: The Remnant Resolve.', '', 'hineni-unwrapping-retreat.webp')
) as v(slug, name, category, town, address, description, phone, logo)
where not exists (select 1 from businesses b where b.slug = v.slug);
