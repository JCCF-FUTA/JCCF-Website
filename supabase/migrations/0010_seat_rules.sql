-- JCCF FUTA website: switch on every seat rule. Run after 0009, once Admin → Contact lists →
-- "Needs your attention" says no seat has more than one person. Safe to run again.
--
-- 0009 switches each rule on by itself when the existing entries already follow it. If one was skipped
-- (0009 printed a notice), this file switches it on. If a seat still has two people, this file stops with
-- "could not create unique index" and changes nothing: resolve the cases in the backoffice and run it again.
--
-- Rules (lib/lists/rules.ts):
--   cop  Committee of Presidents: one President per fellowship per session
--   cogs Committee of General Secretaries: one General Secretary per fellowship per session
--   hx   Household Executives: one person per office per session
--   ua   JCCF Unit Assistants: one assistant per unit per session
--   so   School Officials: one current holder per position

create unique index if not exists contact_list_members_seat_cop  on public.contact_list_members (seat) where seat like 'cop|%';
create unique index if not exists contact_list_members_seat_cogs on public.contact_list_members (seat) where seat like 'cogs|%';
create unique index if not exists contact_list_members_seat_hx   on public.contact_list_members (seat) where seat like 'hx|%';
create unique index if not exists contact_list_members_seat_ua   on public.contact_list_members (seat) where seat like 'ua|%';
create unique index if not exists contact_list_members_seat_so   on public.contact_list_members (seat) where seat like 'so|%';
