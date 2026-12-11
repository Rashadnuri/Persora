-- =============================================================================
-- Presora 2400 — reference data (taxonomies used by marketplace filters and listing forms).
-- Real geography of Azerbaijan and generic service / approach vocabularies; no organization,
-- person or review data. Plans carry NO price: the platform does not bill in the MVP.
-- Idempotent: safe to re-run.
-- =============================================================================

insert into public.cities (slug, name, sort) values
 ('baki',       '{"az":"Bakı","ru":"Баку","en":"Baku"}', 1),
 ('sumqayit',   '{"az":"Sumqayıt","ru":"Сумгайыт","en":"Sumgait"}', 2),
 ('gence',      '{"az":"Gəncə","ru":"Гянджа","en":"Ganja"}', 3),
 ('mingecevir', '{"az":"Mingəçevir","ru":"Мингечевир","en":"Mingachevir"}', 4),
 ('lenkeran',   '{"az":"Lənkəran","ru":"Ленкорань","en":"Lankaran"}', 5),
 ('seki',       '{"az":"Şəki","ru":"Шеки","en":"Shaki"}', 6),
 ('naxcivan',   '{"az":"Naxçıvan","ru":"Нахчыван","en":"Nakhchivan"}', 7)
on conflict (slug) do nothing;

insert into public.districts (city_id, slug, name)
select c.id, d.slug, jsonb_build_object('az', d.az)
from public.cities c
join (values
  ('baki','binegedi','Binəqədi'), ('baki','qaradag','Qaradağ'), ('baki','xetai','Xətai'), ('baki','xezer','Xəzər'),
  ('baki','nerimanov','Nərimanov'), ('baki','nesimi','Nəsimi'), ('baki','nizami','Nizami'), ('baki','sabuncu','Sabunçu'),
  ('baki','sebail','Səbail'), ('baki','suraxani','Suraxanı'), ('baki','yasamal','Yasamal'), ('baki','pirallahi','Pirallahı'),
  ('gence','kepez','Kəpəz'), ('gence','nizami','Nizami')
) as d(city, slug, az) on d.city = c.slug
on conflict (city_id, slug) do nothing;

insert into public.services (slug, name, icon) values
 ('meals',          '{"az":"Qidalanma","en":"Meals"}', 'utensils'),
 ('transport',      '{"az":"Nəqliyyat xidməti","en":"Transport"}', 'bus'),
 ('extended-hours', '{"az":"Uzadılmış iş saatı","en":"Extended hours"}', 'clock'),
 ('medical-room',   '{"az":"Tibb otağı","en":"Medical room"}', 'stethoscope'),
 ('outdoor-play',   '{"az":"Açıq oyun meydançası","en":"Outdoor play area"}', 'trees'),
 ('swimming',       '{"az":"Üzgüçülük","en":"Swimming"}', 'waves'),
 ('music',          '{"az":"Musiqi","en":"Music"}', 'music'),
 ('art',            '{"az":"Rəsm və əl işləri","en":"Art"}', 'palette'),
 ('sport',          '{"az":"İdman","en":"Sport"}', 'dumbbell'),
 ('speech-therapy', '{"az":"Loqoped","en":"Speech therapy"}', 'message-circle'),
 ('psychologist',   '{"az":"Psixoloq","en":"Psychologist"}', 'heart-handshake'),
 ('school-prep',    '{"az":"Məktəbə hazırlıq","en":"School preparation"}', 'graduation-cap')
on conflict (slug) do nothing;

insert into public.educational_approaches (slug, name) values
 ('montessori', '{"az":"Montessori yönümlü","en":"Montessori-inspired"}'),
 ('reggio',     '{"az":"Reggio Emilia ilhamlı","en":"Reggio Emilia-inspired"}'),
 ('play-based', '{"az":"Oyun əsaslı","en":"Play-based"}'),
 ('waldorf',    '{"az":"Waldorf ilhamlı","en":"Waldorf-inspired"}'),
 ('steam',      '{"az":"STEAM yönümlü","en":"STEAM"}'),
 ('classic',    '{"az":"Klassik proqram","en":"Traditional curriculum"}')
on conflict (slug) do nothing;

insert into public.instruction_languages (code, name) values
 ('az', '{"az":"Azərbaycan dili","en":"Azerbaijani"}'),
 ('ru', '{"az":"Rus dili","en":"Russian"}'),
 ('en', '{"az":"İngilis dili","en":"English"}'),
 ('tr', '{"az":"Türk dili","en":"Turkish"}')
on conflict (code) do nothing;

-- Subscription plans: names and limits only. price_minor stays NULL (no billing in the MVP).
insert into public.plans (code, name, limits, features, price_minor, currency, is_public) values
 ('trial',    '{"az":"Sınaq (30 gün)","en":"Trial (30 days)"}', '{"branches":1,"children":60}', '{}', null, 'AZN', true),
 ('standard', '{"az":"Standart","en":"Standard"}', '{"branches":3,"children":300}', '{}', null, 'AZN', true),
 ('network',  '{"az":"Şəbəkə","en":"Network"}', '{"branches":null,"children":null}', '{}', null, 'AZN', true)
on conflict (code) do nothing;
